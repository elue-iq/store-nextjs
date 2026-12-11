// Notifications to the ÉLUE Android app (native/, Google Play), through Google's Firebase Cloud
// Messaging (FCM, free). The phone's token is saved like the others: CustomerPush.endpoint =
// "fcm:<token>" (native/src/lib/push.ts).
//
// The key is a secret read at runtime, like APNS_KEY (apns.ts): the Amplify secret FCM_KEY
// (/amplify/shared/<app id>/FCM_KEY) holds the Firebase service account file (Firebase console →
// Project settings → Service accounts → Generate new private key), pasted as it is. Without it
// nothing is sent to Android and nothing breaks. Never throws.

import { createSign } from "node:crypto";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import type { PushMessage } from "../../../lib/push";

const TIMEOUT_MS = 5000;

type Account = { project_id: string; client_email: string; private_key: string };
let accountCache: { value: Account | null; at: number } | null = null;

function paramName(): string {
  // Same folder as APNS_KEY (customers gets that name in APNS_KEY_PARAM; no extra variable: live
  // is close to Lambda's 4 KB environment limit).
  if (process.env.APNS_KEY_PARAM) return process.env.APNS_KEY_PARAM.replace(/APNS_KEY$/, "FCM_KEY");
  const prefix = (process.env.AMPLIFY_SSM_ENV_CONFIG ?? "").match(/\/amplify\/shared\/[A-Za-z0-9]+\//)?.[0];
  return prefix ? `${prefix}FCM_KEY` : "";
}

async function account(): Promise<Account | null> {
  if (accountCache && Date.now() - accountCache.at < 10 * 60_000) return accountCache.value;
  const name = paramName();
  let value: Account | null = null;
  if (name) {
    try {
      const r = await new SSMClient({}).send(new GetParameterCommand({ Name: name, WithDecryption: true }));
      const a = JSON.parse((r.Parameter?.Value ?? "").trim()) as Partial<Account>;
      if (a.project_id && a.client_email && a.private_key) value = { project_id: a.project_id, client_email: a.client_email, private_key: a.private_key.replace(/\\n/g, "\n") };
      else console.error("fcm: key incomplete");
    } catch (err) {
      if ((err as { name?: string }).name !== "ParameterNotFound") console.error("fcm: key read failed", (err as Error).message);
    }
  }
  accountCache = { value, at: Date.now() };
  return value;
}

// Google's access token for us (from a JWT signed with the service account), good for an hour.
let tokenCache: { token: string; at: number } | null = null;
async function accessToken(a: Account): Promise<string | null> {
  if (tokenCache && Date.now() - tokenCache.at < 50 * 60_000) return tokenCache.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: a.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  try {
    const sig = createSign("RSA-SHA256").update(head).sign(a.private_key).toString("base64url");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${sig}` }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json()) as { access_token?: string; error?: string };
    if (!json.access_token) {
      console.error("fcm: token refused", res.status, json.error ?? "");
      return null;
    }
    tokenCache = { token: json.access_token, at: Date.now() };
    return json.access_token;
  } catch (err) {
    console.error("fcm: token failed", (err as Error).message);
    return null;
  }
}

export const isFcmEndpoint = (endpoint: string) => endpoint.startsWith("fcm:");
export const fcmTokenOk = (token: string) => /^[A-Za-z0-9_:-]{100,400}$/.test(token);

export type FcmTarget = { id: string; endpoint: string };
export type FcmResult = { sent: number; failed: number; gone: string[]; noKey?: boolean };

export async function sendFcm(targets: FcmTarget[], msg: PushMessage): Promise<FcmResult> {
  const out: FcmResult = { sent: 0, failed: 0, gone: [] };
  if (!targets.length) return out;
  const a = await account();
  if (!a) return { ...out, noKey: true };
  const token = await accessToken(a);
  if (!token) return { ...out, failed: targets.length };
  const url = `https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`;
  await Promise.all(
    targets.map(async (t) => {
      const device = t.endpoint.slice("fcm:".length);
      if (!fcmTokenOk(device)) {
        out.gone.push(t.id);
        return;
      }
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({
            message: {
              token: device,
              notification: { title: msg.title, body: msg.body },
              data: { url: msg.url ?? "/" },
              android: {
                priority: "high",
                ttl: `${6 * 3600}s`, // like web push: 6 hours
                collapse_key: msg.tag?.slice(0, 64),
                notification: { channel_id: "default", sound: "default", tag: msg.tag?.slice(0, 64) },
              },
            },
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.ok) {
          out.sent++;
          return;
        }
        const text = await res.text();
        // The app was removed or the token is no longer valid.
        if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) out.gone.push(t.id);
        else if (res.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text)) out.gone.push(t.id);
        else {
          out.failed++;
          console.error("fcm failed", res.status, text.slice(0, 200));
        }
      } catch (err) {
        out.failed++;
        console.error("fcm failed", (err as Error).message);
      }
    }),
  );
  return out;
}
