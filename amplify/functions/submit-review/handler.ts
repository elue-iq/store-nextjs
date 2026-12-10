import type { AppSyncIdentityCognito } from "aws-lambda";
import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import { getAmplifyDataClientConfig } from "@aws-amplify/backend/function/runtime";
import { env } from "$amplify/env/submit-review";
import type { Schema } from "../../data/resource";
import { REVIEW_MAX_COMMENT, firstNameOf, ratingValid } from "../../../lib/reviews";
import { escapeHtml, sendToTelegram } from "../../../lib/telegram";
import { formatIraqiMobile } from "../../../lib/phone";
import { site } from "../../../lib/site";
import { sendPush } from "../place-order/push";

// submitReview: saves the customer's review of one of THEIR delivered orders.
//   - the order must be theirs, delivered, and not reviewed yet (one review per order);
//   - both ratings 1–5; the note is optional and kept exactly as written (trimmed, length-limited);
//   - the review is created (public, never edited), and the order is marked reviewed,
//     which lets the customer order again.

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>({ authMode: "iam" });

type SubmitEvent = Parameters<Schema["submitReview"]["functionHandler"]>[0];
type ActionEvent = Parameters<Schema["reviewAction"]["functionHandler"]>[0];

export const handler = async (event: SubmitEvent | ActionEvent) => {
  if ((event as { info?: { fieldName?: string } }).info?.fieldName === "reviewAction") return reviewAction(event as ActionEvent);
  return submitReview(event as SubmitEvent);
};

const submitReview = async (event: SubmitEvent) => {
  const identity = event.identity as AppSyncIdentityCognito | null;
  if (!identity?.sub || !identity.username) throw new Error("not_signed_in");
  const owner = `${identity.sub}::${identity.username}`;

  const { orderNumber, delivery, taste } = event.arguments;
  const comment = String(event.arguments.comment ?? "").trim().slice(0, REVIEW_MAX_COMMENT) || null;
  if (!ratingValid(delivery) || !ratingValid(taste)) throw new Error("invalid_rating");

  const { data: orders } = await client.models.Order.listOrderByOwner({ owner }, { limit: 200 });
  const order = (orders ?? []).find((o) => o.orderNumber === orderNumber);
  if (!order) throw new Error("not_found");
  if (order.status !== "DELIVERED") throw new Error("not_delivered");
  if (order.reviewed) throw new Error("already_reviewed");

  const deliveredBy =
    order.modonQr || order.courierKind === "MODON"
      ? "مدن Express"
      : order.boxyUid || order.courierKind === "BOXY"
        ? "بوكسي"
        : order.courierKind === "LOCAL"
          ? (order.courierName ?? "توصيل محلي")
          : null;

  // A comment with a link or a phone number is held back (spam or someone's private number): the
  // stars show at once, the team sees the comment and can show it (Apple, guideline 1.2: a filter).
  const held = Boolean(comment && /(https?:\/\/|www\.|\.(com|net|org|iq|me)\b|\d[\d\s-]{8,}\d)/i.test(comment));

  // The order number is the review's key: a second review of the same order is refused.
  const created = await client.models.Review.create({
    orderNumber: order.orderNumber,
    delivery,
    taste,
    comment: held ? null : comment,
    ...(held ? { hiddenComment: comment, commentHidden: true } : {}),
    firstName: firstNameOf(order.name),
    flavors: (order.items ?? []).filter((i): i is NonNullable<typeof i> => Boolean(i)).map((i) => i.slug ?? "").filter(Boolean),
    jars: order.jars,
    deliveredBy,
    phone: order.phone,
    owner,
  });
  if (created.errors?.length || !created.data) {
    console.error("review create failed", JSON.stringify(created.errors));
    const exists = JSON.stringify(created.errors ?? []).includes("ConditionalCheckFailed");
    throw new Error(exists ? "already_reviewed" : "save_failed");
  }

  const { errors } = await client.models.Order.update({ id: order.id, reviewed: true, reviewedAt: new Date().toISOString() });
  if (errors?.length) console.error("marking the order reviewed failed", JSON.stringify(errors));

  // 3 stars or less: the team hears about it now (live only), to call the customer the same day:
  // on their phones (admin app notifications), and on Telegram if that is switched on.
  if (Math.min(delivery, taste) <= 3 && process.env.STAGE === "amplify") {
    await pushLowReview({ id: order.id, orderNumber: order.orderNumber, name: order.name, taste, delivery, comment });
    const text = [
      `<b>⚠️ تقييم منخفض ${order.orderNumber}</b>`,
      `الطعم ${taste}/5 · التوصيل ${delivery}/5${deliveredBy ? ` (${escapeHtml(deliveredBy)})` : ""}`,
      comment ? `«${escapeHtml(comment)}»` : null,
      `${escapeHtml(order.name)} · <a href="https://wa.me/${order.phone}">${formatIraqiMobile(order.phone)}</a>`,
      `<a href="${site.address}/admin?order=${encodeURIComponent(order.orderNumber)}">فتح الطلب</a>`,
    ]
      .filter(Boolean)
      .join("\n");
    if (site.telegramAlerts) {
      await sendToTelegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID, text).catch((err) => console.error("low-review alert failed", err));
    }
  }

  return JSON.stringify({ ok: true });
};

// reviewAction (Apple, guideline 1.2: user content needs reporting and moderation):
//   - "report": anyone; tells the team (Telegram + team phones) at most once an hour per review;
//   - "hide" / "show": team only; hides an abusive COMMENT (the stars stay, the page says a comment
//     was hidden) or puts it back exactly as it was. The text itself is never changed.
const reviewAction = async (event: ActionEvent) => {
  const { action, orderNumber } = event.arguments;
  const reason = String(event.arguments.reason ?? "").trim().slice(0, 300) || null;
  const { data: review } = await client.models.Review.get({ orderNumber });
  if (!review) throw new Error("not_found");

  if (action === "report") {
    const last = review.reportedAt ? Date.parse(review.reportedAt) : 0;
    if (Date.now() - last < 60 * 60 * 1000) return JSON.stringify({ ok: true });
    await client.models.Review.update({ orderNumber, reportedAt: new Date().toISOString() });
    const test = process.env.STAGE === "amplify" ? "" : "🧪 نسخة التطوير: ";
    const text = [
      `<b>${test}🚩 بلاغ عن تقييم ${escapeHtml(orderNumber)}</b>`,
      review.comment ? `«${escapeHtml(review.comment)}»` : "(بلا تعليق)",
      reason ? `السبب: ${escapeHtml(reason)}` : null,
      `راجعوه خلال 24 ساعة: إذا مسيء، أخفوا التعليق من الإدارة ← التقييمات.`,
      `<a href="${site.address}/admin">فتح الإدارة</a>`,
    ]
      .filter(Boolean)
      .join("\n");
    await sendToTelegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID, text).catch((err) => console.error("review report alert failed", err));
    await pushTeam({
      title: `بلاغ عن تقييم ${orderNumber}`,
      body: review.comment ? `«${review.comment.slice(0, 80)}»` : "بلا تعليق",
      url: "/admin",
      tag: `review-report-${orderNumber}`,
    });
    return JSON.stringify({ ok: true });
  }

  if (action === "hide" || action === "show") {
    const identity = event.identity as AppSyncIdentityCognito | null;
    if (!(identity?.groups ?? []).includes("ADMINS")) throw new Error("not_allowed");
    if (action === "hide" && !review.commentHidden) {
      const { errors } = await client.models.Review.update({ orderNumber, comment: null, hiddenComment: review.comment, commentHidden: true });
      if (errors?.length) throw new Error("save_failed");
    }
    if (action === "show" && review.commentHidden) {
      const { errors } = await client.models.Review.update({ orderNumber, comment: review.hiddenComment ?? null, hiddenComment: null, commentHidden: false });
      if (errors?.length) throw new Error("save_failed");
    }
    return JSON.stringify({ ok: true });
  }
  throw new Error("bad_action");
};

// Every team phone that turned notifications on. Best effort: never throws.
async function pushTeam(msg: { title: string; body: string; url: string; tag: string }) {
  try {
    const { data } = await client.models.PushSub.list({ limit: 500 });
    const targets = (data ?? []).map((s) => ({ id: s.id, endpoint: s.endpoint, p256dh: s.p256dh, authKey: s.authKey }));
    if (!targets.length) return;
    const res = await sendPush(targets, msg);
    await Promise.all(res.gone.map((id) => client.models.PushSub.delete({ id }).catch(() => null)));
  } catch (err) {
    console.error("team push failed", (err as Error).message);
  }
}

// Every team phone that turned notifications on. Best effort: never throws.
async function pushLowReview(r: { id: string; orderNumber: string; name: string; taste: number; delivery: number; comment: string | null }) {
  try {
    const { data } = await client.models.PushSub.list({ limit: 500 });
    const targets = (data ?? []).map((s) => ({ id: s.id, endpoint: s.endpoint, p256dh: s.p256dh, authKey: s.authKey }));
    if (!targets.length) return;
    const res = await sendPush(targets, {
      title: `تقييم منخفض ${r.orderNumber}`,
      body: [`الطعم ${r.taste}/5 · التوصيل ${r.delivery}/5`, r.name, r.comment ? `«${r.comment.slice(0, 80)}»` : null].filter(Boolean).join(" · "),
      url: `/admin?order=${encodeURIComponent(r.id)}`,
      tag: `review-${r.id}`,
    });
    await Promise.all(res.gone.map((id) => client.models.PushSub.delete({ id }).catch(() => null)));
  } catch (err) {
    console.error("low-review push failed", (err as Error).message);
  }
}
