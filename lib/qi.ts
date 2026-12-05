// Qi Card payment gateway (developers-gate.qi.iq) — shared by the placeOrder function.
// Plain TypeScript with relative imports only, so it bundles into the function.
//
// Flow: createPayment -> the customer pays on Qi's page (formUrl) -> Qi calls our
// notification address (signed) and sends the customer back to finishPaymentUrl ->
// we check the signature (or ask Qi for the status) before marking the order paid.

import { createVerify, randomUUID } from "node:crypto";
// Docs: https://developers-gate.qi.iq (API v2.0.4).

export type QiConfig = { host: string; username: string; password: string; terminalId: string };

// Qi's public sandbox (developers-gate.qi.iq › Sandbox & Testing). Test branches (dev, local)
// always pay here, never with the live terminal: test card on that docs page, 3-D Secure code 123123.
export const QI_SANDBOX: QiConfig = {
  host: "https://uat-sandbox-3ds-api.qi.iq",
  username: "paymentgatewaytest",
  password: "WHaNFE5C3qlChqNbAzH4",
  terminalId: "237984",
};

// Live: the Amplify secrets QI_API_HOST (e.g. https://3ds-api.qi.iq, without /api/v1),
// QI_USERNAME, QI_PASSWORD, QI_TERMINAL_ID, all from Qi. Test branches: the sandbox.
export function qiFor(production: boolean, env: Record<string, string | undefined>): QiConfig | null {
  return production ? qiConfig(env) : QI_SANDBOX;
}

export function qiConfig(env: Record<string, string | undefined>): QiConfig | null {
  // Accept the address with or without Qi's /api/v1 path.
  const host = String(env.QI_API_HOST ?? "").trim().replace(/\/+$/, "").replace(/\/api\/v1$/i, "");
  const username = String(env.QI_USERNAME ?? "").trim();
  const password = String(env.QI_PASSWORD ?? "").trim();
  const terminalId = String(env.QI_TERMINAL_ID ?? "").trim();
  // "pending" = the live address is not known yet: payments stay off.
  if (!/^https:\/\//i.test(host) || !username || !password || !terminalId) return null;
  return { host, username, password, terminalId };
}

// Qi's public key (RSA 2048), for checking the signature of their notifications.
export const QI_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAp9Q+a/cE2AhU/4Fa5emk
ZcBUGzErBx9kfzVY5Yu86sTaqcgd269JFDp+flaHDRY6sYJRIsVqQxiahzW6h08b
Ts1rqetqje1hy4zBNfKvLxyT1hAYJPeqkcwc8dpNc0LnRbU5ahrqvkkNjNswJuPK
9xOtOqhJzq/6sIuKtAIClbKaKgopmsp3cvlzfcyz4pRHz2W+gB5655dsnK+aQpW+
bxKuWIzRmnuCdFIIJxqwBs4VDqlBlKPbPbU6CPUxNpBxrpWcnR3BeuM6UoCKWnz5
kRxDBk8Vq7F2+qmwwoYWJdgHi3vjrzTaJbXHUN5xO0ZBjdd+lVn9L1bMnapl3PPs
9QIDAQAB
-----END PUBLIC KEY-----`;

export type QiPayment = {
  requestId?: string;
  paymentId?: string;
  // CREATED, FORM_SHOWED, AUTHENTICATION_*, INITIALIZED, STARTED… (still going);
  // SUCCESS; FAILED, AUTHENTICATION_FAILED, ERROR, EXPIRED (final, not paid).
  status?: string;
  canceled?: boolean;
  amount?: number;
  currency?: string;
  creationDate?: string;
  formUrl?: string;
  paymentType?: string; // CARD, ALIPAY (= Pay with Super Qi), PAYMENT_TOKEN
  confirmedAmount?: number;
  // The bank's answer: resultCode "00" = approved; anything else says why it was refused.
  details?: { resultCode?: string; resultDescription?: string; rrn?: string; maskedPan?: string; paymentSystem?: string };
};

// One log line about a payment (no card data: Qi only sends the masked number).
export function qiSummary(p: QiPayment): string {
  return JSON.stringify({
    paymentId: p.paymentId,
    status: p.status,
    canceled: p.canceled,
    amount: p.amount,
    paymentType: p.paymentType,
    resultCode: p.details?.resultCode,
    resultDescription: p.details?.resultDescription,
    card: p.details?.maskedPan,
  });
}

// What a payment's status means for the order.
export function qiOutcome(p: QiPayment): "paid" | "failed" | "pending" {
  const s = String(p.status ?? "").toUpperCase();
  if (s === "SUCCESS" && !p.canceled) return "paid";
  if (p.canceled || ["FAILED", "AUTHENTICATION_FAILED", "ERROR", "EXPIRED"].includes(s)) return "failed";
  return "pending";
}

// Qi's error codes (developers-gate.qi.iq › Error Codes), named in our logs.
const QI_ERRORS: Record<number, string> = {
  1: "ORDER_ALREADY_EXISTS", 2: "ORDER_NOT_FOUND", 3: "ORDER_ALREADY_CANCELLED", 4: "NO_COMPATIBLE_SERVICES_FOUND",
  5: "CAN_NOT_PROCESS_REQUEST", 9: "TERMINAL_NOT_FOUND", 10: "PAYMENT_ALREADY_EXISTS", 12: "PAYMENT_NOT_FOUND",
  14: "PROCESSING_IMPOSSIBLE", 15: "CAN_NOT_CANCEL_PAYMENT", 18: "REFUNDS_NOT_ALLOWED", 20: "REFUND_ERROR",
  21: "VALIDATION_ERROR", 22: "INCORRECT_PAYMENT_STATE", 23: "INTERNAL_SYSTEM_ERROR", 24: "EXTERNAL_SYSTEM_ERROR",
  26: "INVALID_PAYMENT_FORM_DOMAIN", 27: "BAD_CREDENTIALS", 28: "LIMIT_VIOLATION",
};

export type QiResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function qiCall<T>(cfg: QiConfig, path: string, init: RequestInit = {}): Promise<QiResult<T>> {
  try {
    const res = await fetch(`${cfg.host}/api/v1${path}`, {
      ...init,
      headers: {
        "X-Terminal-Id": cfg.terminalId,
        Authorization: `Basic ${Buffer.from(`${cfg.username}:${cfg.password}`).toString("base64")}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    const err = (body as { error?: { code?: number; description?: string } } | null)?.error;
    if (!res.ok || err) {
      const name = err?.code != null ? QI_ERRORS[err.code] : undefined;
      return { ok: false, error: `qi_${err?.code ?? res.status}${name ? `_${name}` : ""}:${err?.description ?? text.slice(0, 120)} [HTTP ${res.status}]` };
    }
    return { ok: true, data: body as T };
  } catch (e) {
    return { ok: false, error: `qi_network:${e instanceof Error ? e.message : "failed"}` };
  }
}

// amount in IQD (whole dinars). requestId: a fresh UUID v4 for every request, as Qi asks
// (our order number travels in additionalInfo). The customer picks how to pay on Qi's page:
// card, or Pay with Super Qi where Qi has turned it on for our terminal.
export async function createPayment(
  cfg: QiConfig,
  i: { orderNumber: string; amount: number; finishUrl: string; notificationUrl: string; name: string; phone: string },
): Promise<QiResult<QiPayment>> {
  const [first, ...rest] = i.name.trim().split(/\s+/);
  const base = {
    amount: Math.round(i.amount),
    currency: "IQD",
    finishPaymentUrl: i.finishUrl,
    notificationUrl: i.notificationUrl,
    additionalInfo: { orderNumber: i.orderNumber },
  };
  const send = (extra: Record<string, unknown>) =>
    qiCall<QiPayment>(cfg, "/payment", { method: "POST", body: JSON.stringify({ requestId: randomUUID(), ...base, ...extra }) });
  const r = await send({
    locale: "ar_AE",
    customerInfo: {
      firstName: first || i.name,
      lastName: rest.join(" ") || undefined,
      phone: `00${i.phone}`,
      accountId: i.phone,
    },
  });
  // A field Qi does not accept (VALIDATION_ERROR): try once with only the required fields.
  if (!r.ok && r.error.startsWith("qi_21")) {
    console.error("Qi refused the payment details, retrying with the required fields only", r.error);
    return send({});
  }
  return r;
}

export function cancelPayment(cfg: QiConfig, paymentId: string): Promise<QiResult<QiPayment>> {
  return qiCall<QiPayment>(cfg, `/payment/${encodeURIComponent(paymentId)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ requestId: randomUUID() }),
  });
}

// Test only: does Qi accept these two addresses for this terminal? Required fields only; an accepted
// test payment (1,000 IQD, never shown to anyone) is cancelled at once.
export async function qiUrlTest(cfg: QiConfig, finishUrl: string, notificationUrl: string): Promise<string> {
  const r = await qiCall<QiPayment>(cfg, "/payment", {
    method: "POST",
    body: JSON.stringify({ requestId: randomUUID(), amount: 1000, currency: "IQD", finishPaymentUrl: finishUrl, notificationUrl }),
  });
  if (!r.ok) return r.error.slice(0, 160);
  const c = r.data.paymentId ? await cancelPayment(cfg, r.data.paymentId) : null;
  return `ACCEPTED (test payment ${c?.ok ? "cancelled" : "not cancelled: " + (c && !c.ok ? c.error.slice(0, 80) : "no id")})`;
}

// Test only: the Create Payment request exactly as Qi's docs show it, with Qi's raw answer.
// Not cancelled: an accepted payment's formUrl can be paid for a real end-to-end test.
export async function qiRawCreate(cfg: QiConfig, finishUrl: string, notificationUrl: string, amount = 1000) {
  const request = {
    requestId: randomUUID(),
    amount,
    locale: "en_US",
    currency: "IQD",
    finishPaymentUrl: finishUrl,
    notificationUrl,
  };
  try {
    const res = await fetch(`${cfg.host}/api/v1/payment`, {
      method: "POST",
      headers: {
        "X-Terminal-Id": cfg.terminalId,
        Authorization: `Basic ${Buffer.from(`${cfg.username}:${cfg.password}`).toString("base64")}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(15_000),
    });
    return { request: { url: `${cfg.host}/api/v1/payment`, terminal: cfg.terminalId, body: request }, status: res.status, body: (await res.text()).slice(0, 1500) };
  } catch (e) {
    return { request, error: String(e).slice(0, 200) };
  }
}

export function getPaymentStatus(cfg: QiConfig, paymentId: string): Promise<QiResult<QiPayment>> {
  return qiCall<QiPayment>(cfg, `/payment/${encodeURIComponent(paymentId)}/status`, { method: "GET" });
}

// Qi signs "paymentId|amount.000|currency|creationDate|status" (missing field = "-")
// with RSA-SHA256 and sends it base64 in the X-Signature header.
// When a notification does not pass this check (another key, e.g. the sandbox's), the caller
// does not trust its body and asks Qi for the payment's status instead (see qiNotification).
export function verifyNotification(body: QiPayment, signatureBase64: string, publicKey = QI_PUBLIC_KEY): boolean {
  if (!signatureBase64) return false;
  const text = [
    body.paymentId || "-",
    body.amount ? `${body.amount}.000` : "-",
    body.currency || "-",
    body.creationDate || "-",
    body.status || "-",
  ].join("|");
  try {
    const v = createVerify("sha256");
    v.update(text, "utf8");
    v.end();
    return v.verify(publicKey, Buffer.from(signatureBase64, "base64"));
  } catch {
    return false;
  }
}

// Connection check for the team: asks Qi about a payment that does not exist. Qi answers
// 27 = wrong username/password, 9 = terminal not known at this address, 12 = payment not
// found (which means login and terminal are both fine). Creates nothing.
export async function qiProbe(cfg: QiConfig): Promise<string> {
  const r = await getPaymentStatus(cfg, randomUUID());
  if (r.ok) return "ok";
  const m = /^qi_(\d+)/.exec(r.error);
  const code = m ? Number(m[1]) : 0;
  const name = QI_ERRORS[code] ?? r.error.slice(0, 60);
  return code === 12 ? "OK: login and terminal accepted (PAYMENT_NOT_FOUND is the expected answer)" : `${code} ${name}`;
}
