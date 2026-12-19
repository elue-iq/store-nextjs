// Notifications to the ÉLUE iPhone app from the App Store (mobile/), through Apple (APNs).
// The phone's token is saved like a web push address: CustomerPush.endpoint = "apns:<token>".
//
// The key is a secret read at runtime, like the VAPID key (push.ts): the Amplify secret
// APNS_KEY (/amplify/shared/<app id>/APNS_KEY) holds the .p8 file from Apple Developer → Keys →
// Apple Push Notifications service, pasted as it is (line breaks or spaces both work). Its Key ID
// and the Team ID are not secret: KEY_ID / TEAM_ID below (or JSON {"keyId","teamId","p8"} in the
// secret). Without the key nothing is sent and nothing breaks. Never throws.

import { connect, constants, type ClientHttp2Session } from "node:http2";
import { createPrivateKey, sign } from "node:crypto";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import type { PushMessage } from "../../../lib/push";

// The live site (branch amplify) serves the App Store app; the test site serves «ÉLUE Beta»
// (TestFlight, and Xcode runs): a separate app, so Apple needs its own bundle id as the topic.
const BUNDLE_ID = process.env.STAGE === "amplify" ? "com.elueiq.app" : "com.elueiq.app.beta";
// From Apple Developer: Keys → the APNs key's Key ID; Membership details → Team ID.
const KEY_ID = "MJ497BVMSR";
const TEAM_ID = "P7QC45R9LQ";
const HOSTS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" } as const;
const TIMEOUT_MS = 5000;

type Key = { keyId: string; teamId: string; p8: string };
let keyCache: { value: Key | null; at: number } | null = null;

async function apnsKey(): Promise<Key | null> {
  if (keyCache && Date.now() - keyCache.at < 10 * 60_000) return keyCache.value;
  const prefix = (process.env.AMPLIFY_SSM_ENV_CONFIG ?? "").match(/\/amplify\/shared\/[A-Za-z0-9]+\//)?.[0];
  const name = process.env.APNS_KEY_PARAM || (prefix ? `${prefix}APNS_KEY` : "");
  let value: Key | null = null;
  if (name) {
    try {
      const r = await new SSMClient({}).send(new GetParameterCommand({ Name: name, WithDecryption: true }));
      const raw = (r.Parameter?.Value ?? "").trim();
      let k: Partial<Key> = {};
      try {
        k = raw.startsWith("{") ? (JSON.parse(raw) as Partial<Key>) : { p8: raw };
      } catch {}
      const p8 = pem(k.p8 ?? "");
      const keyId = k.keyId || KEY_ID;
      const teamId = k.teamId || TEAM_ID;
      if (p8 && keyId && teamId) value = { keyId, teamId, p8 };
      else console.error("apns: key incomplete", { p8: Boolean(p8), keyId: Boolean(keyId), teamId: Boolean(teamId) });
    } catch (err) {
      if ((err as { name?: string }).name !== "ParameterNotFound") console.error("apns: key read failed", (err as Error).message);
    }
  }
  keyCache = { value, at: Date.now() };
  return value;
}

// The .p8 as a proper PEM whatever happened to its line breaks when it was pasted.
function pem(text: string): string | null {
  const body = text
    .replace(/\\n/g, "\n")
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/[^A-Za-z0-9+/=]/g, "");
  if (body.length < 100) return null;
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----\n`;
}

// Apple's token for us (a JWT signed with the key), good for an hour; renewed after 50 minutes.
let jwtCache: { token: string; at: number; keyId: string } | null = null;
function providerToken(k: Key): string {
  if (jwtCache && jwtCache.keyId === k.keyId && Date.now() - jwtCache.at < 50 * 60_000) return jwtCache.token;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${b64({ alg: "ES256", kid: k.keyId })}.${b64({ iss: k.teamId, iat: Math.floor(Date.now() / 1000) })}`;
  const sig = sign("sha256", Buffer.from(head), { key: createPrivateKey(k.p8), dsaEncoding: "ieee-p1363" }).toString("base64url");
  jwtCache = { token: `${head}.${sig}`, at: Date.now(), keyId: k.keyId };
  return jwtCache.token;
}

export const isApnsEndpoint = (endpoint: string) => endpoint.startsWith("apns:");
export const apnsTokenOk = (token: string) => /^[0-9a-f]{64,200}$/i.test(token);

type One = { ok: true } | { ok: false; gone: boolean; status: number; reason: string };

function post(session: ClientHttp2Session, token: string, jwt: string, body: string, collapse?: string): Promise<One> {
  return new Promise((resolve) => {
    const headers: Record<string, string> = {
      [constants.HTTP2_HEADER_METHOD]: "POST",
      [constants.HTTP2_HEADER_PATH]: `/3/device/${token}`,
      authorization: `bearer ${jwt}`,
      "apns-topic": BUNDLE_ID,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 6 * 3600), // like web push: 6 hours
      "content-type": "application/json",
    };
    if (collapse) headers["apns-collapse-id"] = collapse.slice(0, 64);
    const req = session.request(headers);
    let status = 0;
    let data = "";
    const timer = setTimeout(() => {
      req.close();
      resolve({ ok: false, gone: false, status: 0, reason: "timeout" });
    }, TIMEOUT_MS);
    req.on("response", (h) => (status = Number(h[constants.HTTP2_HEADER_STATUS] ?? 0)));
    req.setEncoding("utf8");
    req.on("data", (c: string) => (data += c));
    req.on("end", () => {
      clearTimeout(timer);
      if (status === 200) return resolve({ ok: true });
      let reason = "";
      try {
        reason = String((JSON.parse(data) as { reason?: string }).reason ?? "");
      } catch {}
      // The app was removed, or the token belongs to the other Apple server (see below).
      // DeviceTokenNotForTopic: the token was made by another app (e.g. the App Store app's token saved on the
      // test site), so it can never receive from this site: dropped like an uninstalled app; the app registers again.
      resolve({ ok: false, gone: status === 410 || reason === "Unregistered" || reason === "DeviceTokenNotForTopic", status, reason });
    });
    req.on("error", (e) => {
      clearTimeout(timer);
      resolve({ ok: false, gone: false, status: 0, reason: e.message });
    });
    req.end(body);
  });
}

export type ApnsTarget = { id: string; endpoint: string };
export type ApnsResult = { sent: number; failed: number; gone: string[]; noKey?: boolean };

// Builds from the App Store and TestFlight use Apple's production server; a build run from Xcode
// uses the sandbox. A token sent to the wrong one answers BadDeviceToken, so it is tried on the other.
export async function sendApns(targets: ApnsTarget[], msg: PushMessage): Promise<ApnsResult> {
  const out: ApnsResult = { sent: 0, failed: 0, gone: [] };
  if (!targets.length) return out;
  const k = await apnsKey();
  if (!k) return { ...out, noKey: true };
  let jwt: string;
  try {
    jwt = providerToken(k);
  } catch (err) {
    console.error("apns: signing failed", (err as Error).message);
    return { ...out, failed: targets.length };
  }
  const body = JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: "default" }, url: msg.url });
  const sessions: Partial<Record<keyof typeof HOSTS, ClientHttp2Session>> = {};
  const session = (which: keyof typeof HOSTS) => {
    if (!sessions[which]) {
      const s = connect(HOSTS[which]);
      s.on("error", (e) => console.error("apns: connection", which, e.message));
      sessions[which] = s;
    }
    return sessions[which]!;
  };
  try {
    await Promise.all(
      targets.map(async (t) => {
        const token = t.endpoint.slice("apns:".length);
        if (!apnsTokenOk(token)) {
          out.gone.push(t.id);
          return;
        }
        let r = await post(session("production"), token, jwt, body, msg.tag);
        if (!r.ok && r.reason === "BadDeviceToken") r = await post(session("sandbox"), token, jwt, body, msg.tag);
        if (r.ok) {
          out.sent++;
          console.log("apns sent", BUNDLE_ID, token.slice(0, 8));
        }
        else if (r.gone || r.reason === "BadDeviceToken") out.gone.push(t.id); // refused by both servers
        else {
          out.failed++;
          console.error("apns failed", r.status, r.reason);
        }
      }),
    );
  } finally {
    for (const s of Object.values(sessions)) s?.close();
  }
  return out;
}
