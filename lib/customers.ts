// Knowing our customers: where a visit came from, and the tags that group customers so the team
// can look after them and send a notification to the right people. Used by the server
// (amplify/functions/customers) and the admin screens, so both read tags the same way.
//
// Tags are worked out fresh from the facts every time (care answers, orders, activity), so they
// never go stale; the team's own tags are kept as they wrote them.

import { CARE_KEYS, CARE_LABEL, cleanCare, type CareKey } from "./care";
import { getProduct } from "./products";

// ---- Where a visit came from ------------------------------------------------------

export type Touch = Partial<Record<"utm_source" | "utm_medium" | "utm_campaign" | "ref" | "fbclid" | "referrer", string>>;

// The same rules as the orders' attribution (lib/insights.ts attributionBucket): a paid medium
// first, then a creator link, then an ad click id, then the site that sent them.
export function sourceOf(t: Touch | null | undefined): string {
  if (!t) return "direct";
  const src = (t.utm_source ?? "").toLowerCase();
  if (/^(paid|cpc|ppc|paid[_-]?social|ads?)$/i.test(t.utm_medium ?? "")) return "ad";
  if (t.ref) return `creator:${String(t.ref).toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 40)}`;
  if (t.fbclid) return "ad";
  if (/^(ig|instagram)$/.test(src)) return "instagram";
  if (/^(fb|facebook)$/.test(src)) return "facebook";
  if (/^(wa|whatsapp)$/.test(src)) return "whatsapp";
  if (/^tiktok$/.test(src)) return "tiktok";
  let host = "";
  try {
    host = t.referrer ? new URL(t.referrer).hostname.replace(/^(www|l|lm|m)\./, "") : "";
  } catch {}
  if (/instagram\.com$/.test(host)) return "instagram";
  if (/facebook\.com$|fb\.me$/.test(host)) return "facebook";
  if (/whatsapp\.com$|wa\.me$/.test(host)) return "whatsapp";
  if (/tiktok\.com$/.test(host)) return "tiktok";
  if (/google\./.test(host)) return "google";
  if (src) return src.replace(/[^a-z0-9_.-]/g, "").slice(0, 30) || "direct";
  return host ? "web" : "direct";
}

const SOURCE_LABEL: Record<string, string> = {
  ad: "إعلان",
  instagram: "إنستغرام",
  facebook: "فيسبوك",
  whatsapp: "واتساب",
  tiktok: "تيك توك",
  google: "غوغل",
  web: "موقع آخر",
  direct: "مباشر",
};
export function sourceLabel(key: string | null | undefined): string {
  const k = String(key ?? "");
  if (!k) return "";
  if (k.startsWith("creator:")) return `مؤثر: ${k.slice(8)}`;
  return SOURCE_LABEL[k] ?? k;
}

// ---- Tags ----------------------------------------------------------------------

// The facts a customer's tags are worked out from.
export type CustomerFacts = {
  allergies?: (string | null)[] | null;
  diabetes?: boolean | null;
  firstSeenAt?: string | null;
  firstSource?: string | null;
  lastCartAt?: string | null;
  views?: number | null;
  appAt?: string | null;
  province?: string | null;
  tags?: (string | null)[] | null; // the team's own
  push?: boolean; // a phone with notifications on
  orders: { at: string; slugs: { slug: string; qty: number }[] }[]; // not cancelled
};

const DAY = 86_400_000;

export function autoTags(c: CustomerFacts, now = Date.now()): string[] {
  const tags: string[] = [];
  const care = cleanCare(c);
  for (const a of care.allergies) tags.push(`allergy:${a}`);
  if (care.diabetes) tags.push("diabetes");

  const n = c.orders.length;
  const lastOrder = n ? Math.max(...c.orders.map((o) => Date.parse(o.at))) : 0;
  if (n === 0) tags.push("no-order");
  if (n === 1) tags.push("first-order");
  if (n >= 2) tags.push("repeat");
  if (n >= 4) tags.push("loyal");
  if (n && now - lastOrder > 30 * DAY) tags.push("lapsed");
  if (c.firstSeenAt && now - Date.parse(c.firstSeenAt) < 7 * DAY) tags.push("new");

  if (c.appAt) tags.push("app");
  if (c.push) tags.push("push");

  // Added to the cart and didn't order after it (an hour's grace, within the last week).
  const cartAt = c.lastCartAt ? Date.parse(c.lastCartAt) : 0;
  if (cartAt && cartAt > lastOrder && now - cartAt > 3600_000 && now - cartAt < 7 * DAY) tags.push("cart-left");
  if (!n && (c.views ?? 0) >= 3) tags.push("browsing");

  // Favourite flavor: the one they bought most.
  const bought = new Map<string, number>();
  for (const o of c.orders) for (const l of o.slugs) bought.set(l.slug, (bought.get(l.slug) ?? 0) + l.qty);
  const fav = [...bought.entries()].sort((a, b) => b[1] - a[1])[0];
  if (fav) tags.push(`fav:${fav[0]}`);

  if (c.province) tags.push(`province:${c.province}`);
  if (c.firstSource) tags.push(`src:${c.firstSource}`);
  return tags;
}

export function allTags(c: CustomerFacts, now = Date.now()): string[] {
  const team = (c.tags ?? []).map((t) => cleanTag(t ?? "")).filter(Boolean);
  return [...new Set([...autoTags(c, now), ...team])];
}

// A tag the team writes: short, one line.
export function cleanTag(t: string): string {
  return String(t).replace(/\s+/g, " ").trim().slice(0, 30);
}

const TAG_LABEL: Record<string, string> = {
  diabetes: "سكري",
  "no-order": "بدون طلب",
  "first-order": "طلب واحد",
  repeat: "متكرر",
  loyal: "وفي (4+ طلبات)",
  lapsed: "ما طلب من 30 يوم",
  new: "جديد (هذا الأسبوع)",
  app: "عنده التطبيق",
  push: "الإشعارات شغالة",
  "cart-left": "ترك السلة",
  browsing: "يتصفح بدون طلب",
};

export const isAutoTag = (t: string) => t in TAG_LABEL || /^(allergy|fav|province|src):/.test(t);

export function tagLabel(t: string): string {
  if (TAG_LABEL[t]) return TAG_LABEL[t];
  if (t.startsWith("allergy:")) {
    const k = t.slice(8) as CareKey;
    return `حساسية: ${CARE_KEYS.includes(k) ? CARE_LABEL[k] : k}`;
  }
  if (t.startsWith("fav:")) return `يحب: ${getProduct(t.slice(4))?.nameAr ?? t.slice(4)}`;
  if (t.startsWith("province:")) return t.slice(9);
  if (t.startsWith("src:")) return `جاء من: ${sourceLabel(t.slice(4))}`;
  return t;
}

// Tags in the order the team reads them: care first, then their own, then the rest.
export function sortTags(tags: string[]): string[] {
  const rank = (t: string) => (t.startsWith("allergy:") || t === "diabetes" ? 0 : !isAutoTag(t) ? 1 : 2);
  return [...tags].sort((a, b) => rank(a) - rank(b));
}

// ---- Activity ------------------------------------------------------------------

// What the site records (lib/track.ts). Anything else is refused by the server.
export const EVENT_TYPES = [
  "visit", // a browsing session started (source, landing page)
  "page", // a page opened
  "view_product",
  "add_to_cart",
  "remove_from_cart",
  "checkout", // the order page opened with a cart
  "order", // an order placed (its number)
  "sign_in",
  "app_open", // the installed app opened
  "push_on", // notifications turned on
  "push_open", // a notification opened
  "offer_shown", // the «download the app» popup
  "offer_click",
  "install_page",
  "care_saved",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_LABEL: Record<EventType, string> = {
  visit: "زيارة",
  page: "فتح صفحة",
  view_product: "شاف منتج",
  add_to_cart: "أضاف للسلة",
  remove_from_cart: "شال من السلة",
  checkout: "فتح صفحة الطلب",
  order: "طلب",
  sign_in: "سجّل دخول",
  app_open: "فتح التطبيق",
  push_on: "شغّل الإشعارات",
  push_open: "فتح إشعار",
  offer_shown: "شاف عرض التطبيق",
  offer_click: "ضغط عرض التطبيق",
  install_page: "فتح صفحة التنزيل",
  care_saved: "حدّث معلومات الحساسية",
};
