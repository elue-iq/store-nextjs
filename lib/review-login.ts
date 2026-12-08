// The login for Apple's and Google's app reviewers: they can't receive our WhatsApp code, so this
// one number signs in with a fixed code (no WhatsApp message is sent). Give both to the reviewer in
// App Store Connect (App Review Information → Sign-in required) and Play Console (App access).
//
// Orders from this number are test orders: Telegram marks them «لا تجهزوه», and they never go to
// Eatix, Meta or the customer's WhatsApp confirmation (place-order).
// The number 0700 000 2026 is not a real Iraqi line (07 00 is unassigned).

export const REVIEW_LOGIN = { phone: "9647000002026", code: "7473" } as const;

export const isReviewPhone = (phone: string | null | undefined) =>
  String(phone ?? "").replace(/^\+/, "") === REVIEW_LOGIN.phone;
