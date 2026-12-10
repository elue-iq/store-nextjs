// Sign-in with the WhatsApp code, straight against Cognito (the same user pool and the same
// three code functions as the website: amplify/auth). No password the customer ever sees:
// 1. sign up the number (the first time only; it is confirmed by the pre-sign-up function),
// 2. start a custom sign-in: the server sends the 4-digit code on WhatsApp,
// 3. answer with the code (3 tries), and keep the tokens on this phone (Keychain).

import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { backend } from "./config";

export type Tokens = { id: string; access: string; refresh: string; expiresAt: number };

const KEY = `elue.tokens.${backend.stage}`;

async function call<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://cognito-idp.${backend.region}.amazonaws.com/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-amz-json-1.1", "X-Amz-Target": `AWSCognitoIdentityProviderService.${action}` },
    body: JSON.stringify({ ClientId: backend.clientId, ...body }),
  });
  const json = (await res.json().catch(() => ({}))) as T & { __type?: string; message?: string };
  if (!res.ok) {
    const err = new Error(`${json.__type ?? res.status} ${json.message ?? ""}`) as Error & { code?: string };
    err.code = String(json.__type ?? "").split("#").pop();
    throw err;
  }
  return json;
}

function randomPassword(): string {
  const bytes = Crypto.getRandomBytes(24);
  return `Aa1!${Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("")}`;
}

// Storage: the Keychain on the phone; the browser's storage in the web preview.
const store = {
  get: async (): Promise<string | null> => (Platform.OS === "web" ? globalThis.localStorage?.getItem(KEY) ?? null : SecureStore.getItemAsync(KEY)),
  set: async (v: string) => (Platform.OS === "web" ? globalThis.localStorage?.setItem(KEY, v) : SecureStore.setItemAsync(KEY, v)),
  del: async () => (Platform.OS === "web" ? globalThis.localStorage?.removeItem(KEY) : SecureStore.deleteItemAsync(KEY)),
};

export async function savedTokens(): Promise<Tokens | null> {
  try {
    const raw = await store.get();
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

async function keep(r: { IdToken: string; AccessToken: string; RefreshToken?: string; ExpiresIn: number }, refresh?: string): Promise<Tokens> {
  const t: Tokens = { id: r.IdToken, access: r.AccessToken, refresh: r.RefreshToken ?? refresh ?? "", expiresAt: Date.now() + (r.ExpiresIn - 120) * 1000 };
  await store.set(JSON.stringify(t));
  return t;
}

export async function forgetTokens() {
  await store.del().catch(() => undefined);
}

// The waiting sign-in between «send code» and «confirm».
let pending: { session: string; username: string } | null = null;

export type SendResult = "sent" | "rate_limited" | "locked" | "invalid_phone" | "failed";
export type ConfirmResult = "ok" | "wrong" | "expired" | "failed";

// phone: 9647XXXXXXXXX
export async function sendCode(phone: string): Promise<SendResult> {
  const username = `+${phone}`;
  try {
    await call("SignUp", { Username: username, Password: randomPassword(), UserAttributes: [{ Name: "phone_number", Value: username }] });
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code !== "UsernameExistsException") {
      if (e.message.includes("invalid_phone")) return "invalid_phone";
      console.warn("signUp failed", e.message);
      return "failed";
    }
  }
  try {
    const r = await call<{ Session: string; ChallengeName?: string; ChallengeParameters?: { USERNAME?: string } }>("InitiateAuth", {
      AuthFlow: "CUSTOM_AUTH",
      AuthParameters: { USERNAME: username },
    });
    if (r.ChallengeName !== "CUSTOM_CHALLENGE") return "failed";
    pending = { session: r.Session, username: r.ChallengeParameters?.USERNAME ?? username };
    return "sent";
  } catch (err) {
    const m = (err as Error).message;
    if (m.includes("locked")) return "locked";
    if (m.includes("rate_limited")) return "rate_limited";
    console.warn("signIn failed", m);
    return "failed";
  }
}

export async function confirmCode(code: string): Promise<{ result: ConfirmResult; tokens?: Tokens }> {
  if (!pending) return { result: "expired" };
  try {
    const r = await call<{
      Session?: string;
      ChallengeName?: string;
      AuthenticationResult?: { IdToken: string; AccessToken: string; RefreshToken: string; ExpiresIn: number };
    }>("RespondToAuthChallenge", {
      ChallengeName: "CUSTOM_CHALLENGE",
      Session: pending.session,
      ChallengeResponses: { USERNAME: pending.username, ANSWER: code },
    });
    if (r.AuthenticationResult) {
      pending = null;
      return { result: "ok", tokens: await keep(r.AuthenticationResult) };
    }
    if (r.ChallengeName === "CUSTOM_CHALLENGE" && r.Session) {
      pending = { ...pending, session: r.Session };
      return { result: "wrong" };
    }
    return { result: "failed" };
  } catch (err) {
    const e = err as Error & { code?: string };
    pending = null;
    // 3 wrong tries, or the 5-minute window closed.
    if (e.code === "NotAuthorizedException" || /expired|session/i.test(e.message)) return { result: "expired" };
    console.warn("confirm failed", e.message);
    return { result: "failed" };
  }
}

// A fresh id token (renewed with the refresh token, valid 180 days). null = signed out.
export async function freshTokens(): Promise<Tokens | null> {
  const t = await savedTokens();
  if (!t) return null;
  if (t.expiresAt > Date.now()) return t;
  try {
    const r = await call<{ AuthenticationResult: { IdToken: string; AccessToken: string; ExpiresIn: number } }>("InitiateAuth", {
      AuthFlow: "REFRESH_TOKEN_AUTH",
      AuthParameters: { REFRESH_TOKEN: t.refresh },
    });
    return await keep(r.AuthenticationResult, t.refresh);
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code === "NotAuthorizedException") {
      await forgetTokens();
      return null;
    }
    return t; // offline: keep the login, the call will fail and be retried
  }
}

export async function signOutRemote() {
  const t = await savedTokens();
  if (t?.refresh) await call("RevokeToken", { Token: t.refresh }).catch(() => undefined);
  await forgetTokens();
}

// The id token's claims: phone, the owner key of this customer's orders, team member or not.
export function claimsOf(idToken: string): { sub: string; username: string; phone: string; groups: string[] } {
  const part = idToken.split(".")[1] ?? "";
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
  let c: Record<string, unknown> = {};
  try {
    c = JSON.parse(globalThis.atob(b64));
  } catch {}
  return {
    sub: String(c.sub ?? ""),
    username: String(c["cognito:username"] ?? c.sub ?? ""),
    phone: String(c.phone_number ?? "").replace(/^\+/, ""),
    groups: Array.isArray(c["cognito:groups"]) ? (c["cognito:groups"] as string[]) : [],
  };
}
