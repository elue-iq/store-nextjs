// Sends web push notifications to the team's phones (see lib/push.ts).
// The private key is a secret read at runtime from Amplify's secret store
// (/amplify/shared/<app id>/VAPID_PRIVATE_KEY), like the Meta token: without it nothing is
// sent and nothing breaks. Never throws; never waits more than a few seconds per phone.

import webpush from "web-push";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { PUSH_SUBJECT, VAPID_PUBLIC_KEY, type PushMessage } from "../../../lib/push";
import { isApnsEndpoint, sendApns } from "./apns";
import { isFcmEndpoint, sendFcm } from "./fcm";

const TIMEOUT_MS = 4000;
let keyCache: { value: string | null; at: number } | null = null;

async function privateKey(): Promise<string | null> {
  if (keyCache && Date.now() - keyCache.at < 10 * 60_000) return keyCache.value;
  // The secret's name comes from the shared prefix in AMPLIFY_SSM_ENV_CONFIG (a dedicated
  // env var would push the function past Lambda's 4 KB limit on live).
  // A function without secrets of its own (customers) is given the name in VAPID_KEY_PARAM.
  const prefix = (process.env.AMPLIFY_SSM_ENV_CONFIG ?? "").match(/\/amplify\/shared\/[A-Za-z0-9]+\//)?.[0];
  const name = process.env.VAPID_KEY_PARAM || (prefix ? `${prefix}VAPID_PRIVATE_KEY` : "");
  let value: string | null = null;
  if (name) {
    try {
      const r = await new SSMClient({}).send(new GetParameterCommand({ Name: name, WithDecryption: true }));
      value = r.Parameter?.Value?.trim() || null;
    } catch (err) {
      if ((err as { name?: string }).name !== "ParameterNotFound") console.error("push: key read failed", (err as Error).message);
    }
  }
  keyCache = { value, at: Date.now() };
  return value;
}

export type PushTarget = { id: string; endpoint: string; p256dh: string; authKey: string };
export type PushResult = { sent: number; failed: number; gone: string[]; noKey?: boolean };

// Sends one message to every phone. Phones that unsubscribed or reinstalled answer 404/410:
// their ids come back in `gone`, so the caller removes them.
// The iPhone app from the App Store ("apns:<token>") goes through Apple (apns.ts), the Android app
// from Google Play ("fcm:<token>") through Google (fcm.ts).
export async function sendPush(targets: PushTarget[], msg: PushMessage): Promise<PushResult> {
  const apple = targets.filter((t) => isApnsEndpoint(t.endpoint));
  const android = targets.filter((t) => isFcmEndpoint(t.endpoint));
  const web = targets.filter((t) => !isApnsEndpoint(t.endpoint) && !isFcmEndpoint(t.endpoint));
  const [a, g, w] = await Promise.all([sendApns(apple, msg), sendFcm(android, msg), sendWebPush(web, msg)]);
  return {
    sent: a.sent + g.sent + w.sent,
    failed: a.failed + g.failed + w.failed,
    gone: [...a.gone, ...g.gone, ...w.gone],
    // «no key» only when nothing could be sent for lack of a key.
    noKey:
      (apple.length ? Boolean(a.noKey) : true) && (android.length ? Boolean(g.noKey) : true) && (web.length ? Boolean(w.noKey) : true) && targets.length > 0
        ? true
        : undefined,
  };
}

async function sendWebPush(targets: PushTarget[], msg: PushMessage): Promise<PushResult> {
  if (!targets.length) return { sent: 0, failed: 0, gone: [] };
  const key = await privateKey();
  if (!key) return { sent: 0, failed: 0, gone: [], noKey: true };
  const options = {
    vapidDetails: { subject: PUSH_SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey: key },
    TTL: 6 * 3600, // a phone that is off still gets it within 6 hours
    urgency: "high" as const,
    timeout: TIMEOUT_MS,
  };
  const results = await Promise.allSettled(
    targets.map((t) =>
      webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.authKey } }, JSON.stringify(msg), options),
    ),
  );
  const out: PushResult = { sent: 0, failed: 0, gone: [] };
  results.forEach((r, i) => {
    if (r.status === "fulfilled") out.sent++;
    else {
      const code = (r.reason as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) out.gone.push(targets[i].id);
      else {
        out.failed++;
        console.error("push failed", code ?? "", String((r.reason as Error)?.message ?? r.reason).slice(0, 200));
      }
    }
  });
  return out;
}
