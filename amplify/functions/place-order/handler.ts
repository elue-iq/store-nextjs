import { setDefaultResultOrder } from "node:dns";
import type { AppSyncIdentityCognito } from "aws-lambda";
import {
  AdminCreateUserCommand,
  AdminGetUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
  UsernameExistsException,
} from "@aws-sdk/client-cognito-identity-provider";
import { randomBytes, randomUUID } from "node:crypto";
import {
  ConditionalCheckFailedException,
  DeleteItemCommand,
  DynamoDBClient,
  PutItemCommand,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";
import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import { getAmplifyDataClientConfig } from "@aws-amplify/backend/function/runtime";
import { env } from "$amplify/env/place-order";
import type { Schema } from "../../data/resource";
import { MAX_WHOLESALE_QTY, priceCart, type CartItem } from "../../../lib/order-text";
import { checkDelivery, cleanDelivery } from "../../../lib/validate";
import { normalizeIraqiMobile } from "../../../lib/phone";
import { buildOrderMessage, sendToTelegram } from "../../../lib/telegram";
import { isReviewPhone } from "../../../lib/review-login";
import { apnsTokenOk, isApnsEndpoint } from "./apns";
import { fcmTokenOk, isFcmEndpoint } from "./fcm";
import { newOrderPush, type PushMessage } from "../../../lib/push";
import { sendPush } from "./push";
import { eatixConfig, eatixFields, sendOrder, toEatixOrder } from "../../../lib/eatix";
import { OPEN_STATUSES, ORDER_RULES } from "../../../lib/order-rules";
import { freeDeliveryFor, needsPayRef, site } from "../../../lib/site";
import { baghdadToday, cleanOrderDay, cleanSlotDate, DEFAULT_SLOT, onBaghdadDay, isSlotKey, SLOT_PROVINCE } from "../../../lib/delivery-slot";
import { clientIp, cleanTracking, sendPurchase, type Tracking } from "./meta";
import { sendOrderConfirmation } from "../../../lib/orderConfirmation";
import { pendingReview } from "../../../lib/reviews";
import { createPayment, getPaymentStatus, qiRawCreate, qiUrlTest, qiConfig, qiFor, qiOutcome, qiProbe, qiSummary, QI_SANDBOX, verifyNotification, type QiPayment } from "../../../lib/qi";
import { GetFunctionUrlConfigCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { getProduct } from "../../../lib/products";
import { cartConflicts, careSummary, cleanCare } from "../../../lib/care";
import { catalogFrom, type Catalog } from "../../../lib/product-settings";
import { pointsSummary, type PointsSummary } from "../../../lib/loyalty";
import { liveReward, rewardProblem, rewardProblemText, rewardRule, rewardTitle, sortRewards, type Reward } from "../../../lib/rewards";
import { cleanUnitPrice, isWholesale, WHOLESALE } from "../../../lib/wholesale";
import { cleanGiftPicks, giftCampaignLive, giftLines, MANUAL_GIFT, paidLines, type GiftDrop, type GiftPick, type GiftQuote } from "../../../lib/gifts";
import { countsAgainstCap, giftProblem, giftsUsed, offerOf, pickLive, reconcileGifts, rulesOf, setGiftUnits, type GiftProblem, type GiftRules } from "./gifts";
import { BatchGetItemCommand } from "@aws-sdk/client-dynamodb";
import {
  commissionFor,
  couponHint,
  couponLabel,
  couponProblem,
  couponProblemText,
  creditBalance,
  normalizeCode,
  priceOrder,
  type Coupon,
  type CouponKind,
  type CouponRule,
} from "../../../lib/coupons";

// placeOrder: the only way an order is created.
// 1. Checks the customer is logged in (their WhatsApp number comes from the login, not the form).
// 2. Checks name/address and prices the cart from our own product list.
// 3. Saves the order in DynamoDB.            <- the order is safe from here on
// 3b. Paying now with Qi Card: the order waits (not sent to Telegram/Eatix) until Qi confirms the
//     payment, by its signed notification (function URL) or by qiConfirm when the customer returns.
// 4. Sends it to the Telegram group (3 tries). If Telegram fails the order is
//    still saved and shows on /admin.

// Lambda has no IPv6 route to the internet; connecting to Telegram over IPv6
// first made some requests hang until they timed out.
setDefaultResultOrder("ipv4first");

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>({ authMode: "iam" });
const cognito = new CognitoIdentityProviderClient({});

// The website calls us with the customer's access token, which carries their
// id but not their phone number, so the number is read from the login record.
async function customerPhone(identity: AppSyncIdentityCognito | null): Promise<string | null> {
  if (!identity?.sub || !identity.username) return null;
  const fromToken = String(identity.claims?.phone_number ?? "");
  if (/^\+9647\d{9}$/.test(fromToken)) return fromToken.slice(1);
  try {
    const user = await cognito.send(
      new AdminGetUserCommand({ UserPoolId: process.env.USER_POOL_ID, Username: identity.username }),
    );
    const phone = user.UserAttributes?.find((a) => a.Name === "phone_number")?.Value ?? "";
    return /^\+9647\d{9}$/.test(phone) ? phone.slice(1) : null;
  } catch (err) {
    console.error("customer lookup failed", err);
    return null;
  }
}

// The customer's account ("sub::username", the order's owner) for a WhatsApp
// number, so an order the team places shows in the customer's «طلباتي».
// null when the customer has never logged in.
async function ownerForPhone(phone: string): Promise<string | null> {
  try {
    const res = await cognito.send(
      new ListUsersCommand({ UserPoolId: process.env.USER_POOL_ID, Filter: `phone_number = "+${phone}"`, Limit: 1 }),
    );
    const user = res.Users?.[0];
    const sub = user?.Attributes?.find((a) => a.Name === "sub")?.Value;
    return user?.Username && sub ? `${sub}::${user.Username}` : null;
  } catch (err) {
    console.error("customer search failed", err);
    return null;
  }
}

// The customer's account for an order the team places. If the number has never
// logged in, the account is created now (same kind of account the website makes
// on first login), so the order is theirs from the start and they see it, with
// their points, as soon as they log in with that WhatsApp number. Returns
// created=true only for a new account, so its saved details can be filled in.
async function ensureCustomer(phone: string): Promise<{ owner: string | null; created: boolean }> {
  const existing = await ownerForPhone(phone);
  if (existing) return { owner: existing, created: false };
  try {
    const res = await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId: process.env.USER_POOL_ID,
        Username: `+${phone}`,
        UserAttributes: [
          { Name: "phone_number", Value: `+${phone}` },
          { Name: "phone_number_verified", Value: "true" },
        ],
        MessageAction: "SUPPRESS", // no SMS from Cognito: the customer logs in with a WhatsApp code
      }),
    );
    // Same as a self-made account: confirmed, with a random password nobody uses.
    await cognito.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: process.env.USER_POOL_ID,
        Username: res.User?.Username,
        Password: `Aa1!${randomBytes(18).toString("base64url")}`,
        Permanent: true,
      }),
    );
    const sub = res.User?.Attributes?.find((a) => a.Name === "sub")?.Value;
    return res.User?.Username && sub ? { owner: `${sub}::${res.User.Username}`, created: true } : { owner: null, created: false };
  } catch (err) {
    if (err instanceof UsernameExistsException) return { owner: await ownerForPhone(phone), created: false };
    console.error("creating the customer account failed", err);
    return { owner: null, created: false };
  }
}

const dynamo = new DynamoDBClient({});
const eatixCfg = eatixConfig(env as unknown as Record<string, string>);

// Production is the "amplify" branch; any other branch (dev) is a test copy:
// order numbers start with DEV- and nothing is sent to the team's Telegram.
const PRODUCTION = process.env.STAGE === "amplify";

// One order at a time per customer: a short lock so two requests sent at the
// same moment can't both pass the checks below.
async function lockCustomer(owner: string): Promise<boolean> {
  const now = Date.now();
  try {
    await dynamo.send(
      new PutItemCommand({
        TableName: process.env.COUNTERS_TABLE,
        Item: { id: { S: `lock#${owner}` }, until: { N: String(now + 30_000) } },
        ConditionExpression: "attribute_not_exists(id) OR #u < :now",
        ExpressionAttributeNames: { "#u": "until" },
        ExpressionAttributeValues: { ":now": { N: String(now) } },
      }),
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

async function unlockCustomer(owner: string) {
  await dynamo
    .send(new DeleteItemCommand({ TableName: process.env.COUNTERS_TABLE, Key: { id: { S: `lock#${owner}` } } }))
    .catch((err) => console.error("unlock failed", err));
}

// The customer's limits: one open order, a few orders a day.
async function checkCustomerLimits(owner: string, isTeam: boolean) {
  const { data } = await client.models.Order.listOrderByOwner(
    { owner },
    { limit: 200, selectionSet: ["id", "orderNumber", "status", "createdAt", "reviewed", "qiStatus", "paid", "giftCampaignId"] },
  );
  let orders = data ?? [];
  // An order still waiting for a Qi payment the customer walked away from: they are starting
  // again, so it is cancelled and doesn't count as an open order.
  const abandoned = orders.filter((o) => o.qiStatus === "CREATED" && !o.paid && o.status === "NEW");
  for (const o of abandoned) {
    await client.models.Order.update({ id: o.id, status: "CANCELLED", qiStatus: "FAILED" }).catch((err) =>
      console.error("cancelling an abandoned payment order failed", err),
    );
    await releaseGift(o);
  }
  if (abandoned.length) orders = orders.filter((o) => !abandoned.includes(o));
  const open = orders.filter((o) => (OPEN_STATUSES as readonly string[]).includes(o.status));
  if (open.length >= ORDER_RULES.maxOpenOrders) {
    open.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    throw new Error(`open_order:${open[0].orderNumber}`);
  }
  // The latest delivered order must be reviewed first (customers only; see lib/reviews.ts).
  if (site.reviewRequiredToReorder && !isTeam) {
    const waiting = pendingReview(orders);
    if (waiting) throw new Error(`review_required:${waiting.orderNumber}`);
  }
  // A Qi payment that never opened (or was walked away from) is not an order the customer
  // placed: it doesn't count towards the daily limit.
  const failedPayment = (o: (typeof orders)[number]) => o.status === "CANCELLED" && o.qiStatus === "FAILED" && !o.paid;
  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  if (orders.filter((o) => o.createdAt > dayAgo && !failedPayment(o)).length >= ORDER_RULES.maxOrdersPer24h) {
    throw new Error("too_many_orders");
  }
}

// Next order number: EL-0001, EL-0002, ... (atomic, never repeats).
async function nextOrderNumber(): Promise<string> {
  const res = await dynamo.send(
    new UpdateItemCommand({
      TableName: process.env.COUNTERS_TABLE,
      Key: { id: { S: "order" } },
      UpdateExpression: "ADD #n :one",
      ExpressionAttributeNames: { "#n": "value" },
      ExpressionAttributeValues: { ":one": { N: "1" } },
      ReturnValues: "UPDATED_NEW",
    }),
  );
  const n = Number(res.Attributes?.value?.N ?? "0");
  return `${PRODUCTION ? "EL" : "DEV"}-${String(n).padStart(4, "0")}`;
}

// The products (/admin «المنتجات»: every product is a row there, nothing is in the code), with
// sold out, hidden and discounts (lib/product-settings.ts). Read fresh when an order is priced.
// On a failed read the list stays as it was (catalogFrom(null)).
async function productCatalog(): Promise<Catalog> {
  const { data, errors } = await client.models.ProductSetting.list({ limit: 500 });
  if (errors?.length) console.error("product settings failed", JSON.stringify(errors));
  const catalog = catalogFrom(errors?.length && !data?.length ? null : data);
  catalogAt = Date.now();
  return catalog;
}

// Every request needs the product list (names, prices, gift campaigns): read it when this
// function instance starts and again when it's more than a minute old.
let catalogAt = 0;
async function warmCatalog(): Promise<void> {
  if (Date.now() - catalogAt < 60_000) return;
  try {
    await productCatalog();
  } catch (err) {
    console.error("product settings failed", err);
  }
}

function baghdadTime(d: Date): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Baghdad", dateStyle: "short", timeStyle: "short" }).format(d);
}

// ---- Coupons, credit and affiliate campaigns (rules in lib/coupons.ts) ----------

type CampaignRecord = Schema["Campaign"]["type"];

const asCoupon = (c: Schema["Coupon"]["type"]): Coupon => ({ ...c, kind: c.kind as CouponKind });
const ruleOf = (c: Coupon): CouponRule => ({
  code: c.code,
  kind: c.kind,
  value: c.value ?? null,
  maxDiscount: c.maxDiscount ?? null,
  buyQty: c.buyQty ?? null,
  freeQty: c.freeQty ?? null,
  minJars: c.minJars ?? null,
});

async function getCoupon(code: string): Promise<Coupon | null> {
  if (!code) return null;
  const { data } = await client.models.Coupon.get({ code });
  return data ? asCoupon(data) : null;
}

const liveCampaign = (c: CampaignRecord | null | undefined, now = new Date()) =>
  Boolean(c && c.active !== false && (!c.startsAt || now >= new Date(c.startsAt)) && (!c.endsAt || now <= new Date(c.endsAt)));

async function campaignBySlug(slug: string): Promise<CampaignRecord | null> {
  const clean = slug.trim().toLowerCase().slice(0, 40);
  if (!clean) return null;
  const { data } = await client.models.Campaign.list({ filter: { slug: { eq: clean } }, limit: 1000 });
  return (data ?? []).find((c) => liveCampaign(c)) ?? null;
}

async function campaignById(id: string | null | undefined): Promise<CampaignRecord | null> {
  if (!id) return null;
  const { data } = await client.models.Campaign.get({ id });
  return data ?? null;
}

type History = {
  id: string;
  status: string;
  couponCode?: string | null;
  cashback?: number | null;
  creditUsed?: number | null;
  giftCampaignId?: string | null;
  total: number;
  pointsSpent?: number | null;
  saleType?: string | null;
}[];

// A customer's earlier orders (by WhatsApp number), for coupon limits and credit.
async function historyFor(phone: string): Promise<History> {
  const { data } = await client.models.Order.listOrderByPhone(
    { phone },
    { limit: 500, selectionSet: ["id", "status", "couponCode", "cashback", "creditUsed", "giftCampaignId", "total", "pointsSpent", "saleType"] },
  );
  return (data ?? []) as History;
}

// ---- Loyalty points and rewards (lib/loyalty.ts, lib/rewards.ts) -------------------------

async function pointsOf(phone: string, history?: History): Promise<PointsSummary> {
  const [orders, grants] = await Promise.all([
    history ?? historyFor(phone),
    client.models.PointsGrant.listPointsGrantByPhone({ phone }, { limit: 500, selectionSet: ["points"] }).then((r) => r.data ?? []),
  ]);
  return pointsSummary(orders, grants);
}

async function liveRewards(): Promise<Reward[]> {
  const { data, errors } = await client.models.Reward.list({ limit: 200 });
  if (errors?.length) console.error("rewards failed", JSON.stringify(errors));
  return sortRewards((data ?? []).filter((r) => liveReward(r)));
}

const flavorName = (slug: string) => getProduct(slug)?.nameAr;

// myPoints: the signed-in customer's points; the team may ask for a customer's (phone).
async function myPoints(event: { identity: unknown; arguments: { phone?: string | null } }) {
  const identity = event.identity as AppSyncIdentityCognito | null;
  const isTeam = Boolean(identity && (identity.groups ?? []).includes("ADMINS"));
  const phone = isTeam && event.arguments.phone ? normalizeIraqiMobile(String(event.arguments.phone)) : identity && "sub" in identity ? await customerPhone(identity) : null;
  if (!phone) throw new Error("not_signed_in");
  return JSON.stringify(await pointsOf(phone));
}

// Uses of a coupon by everyone: an atomic counter, refused once maxUses is reached.
async function takeCouponUse(code: string, maxUses: number | null | undefined): Promise<boolean> {
  try {
    await dynamo.send(
      new UpdateItemCommand({
        TableName: process.env.COUNTERS_TABLE,
        Key: { id: { S: `coupon#${code}` } },
        UpdateExpression: "ADD #n :one",
        ...(maxUses ? { ConditionExpression: "attribute_not_exists(#n) OR #n < :max" } : {}),
        ExpressionAttributeNames: { "#n": "value" },
        ExpressionAttributeValues: { ":one": { N: "1" }, ...(maxUses ? { ":max": { N: String(maxUses) } } : {}) },
      }),
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

type Deal = {
  coupon: Coupon | null;
  couponError: string | null;
  hint: string | null;
  campaign: CampaignRecord | null;
  credit: number;
};

// Works out which coupon and campaign apply. A typed code wins; otherwise the campaign's
// own coupon (visitor from its link). history = null for a visitor who isn't signed in.
async function findDeal(o: {
  couponCode: string;
  ref: string;
  jars: number;
  phone: string | null;
  history: History | null;
  useCredit: boolean;
  owner?: string | null; // the customer ordering for themselves (not the team)
  appDevice?: string | null; // the installed app's notification address (only sent from the app)
}): Promise<Deal> {
  const linkCampaign = o.ref ? await campaignBySlug(o.ref) : null;
  const code = normalizeCode(o.couponCode) || normalizeCode(linkCampaign?.couponCode);
  const coupon = await getCoupon(code);
  const now = new Date();
  let problem = code ? couponProblem(coupon, { now, jars: o.jars }) : null;
  if (!problem && coupon && o.history) {
    const uses = o.history.filter((h) => h.status !== "CANCELLED" && h.couponCode === coupon.code).length;
    const previous = o.history.filter((h) => h.status !== "CANCELLED").length;
    problem = couponProblem(coupon, { now, jars: o.jars, customerUses: uses, previousOrders: previous });
  }
  // The app gift (site.appGift.code): only from the installed app, with its notifications on.
  const appProblem =
    !problem && coupon && coupon.code === site.appGift.code ? await appGiftProblem(o.owner ?? null, o.appDevice ?? null, o.owner ? o.phone : null) : null;
  const usable = coupon && !problem && !appProblem ? coupon : null;
  // The coupon's campaign (code shared by an influencer) counts first; else the link's.
  const couponCampaign = usable?.campaignId ? await campaignById(usable.campaignId) : null;
  const campaign = liveCampaign(couponCampaign) ? couponCampaign : linkCampaign;
  return {
    coupon: usable,
    couponError: appProblem
      ? APP_GIFT_TEXT[appProblem]
      : code && problem
        ? couponProblemText(problem, coupon)
        : null,
    hint: coupon && (!problem || problem === "min_jars") ? couponHint(ruleOf(coupon), o.jars) : null,
    campaign,
    credit: o.useCredit && o.history ? creditBalance(o.history) : 0,
  };
}

// ---- Gift campaigns (rules in ./gifts.ts and lib/gifts.ts) --------------------------

async function liveGift(): Promise<GiftRules | null> {
  const { data } = await client.models.GiftCampaign.list({ limit: 200 });
  const c = pickLive(data ?? []);
  return c ? rulesOf(c) : null;
}

const loadGiftOrder = async (id: string) =>
  (await client.models.Order.get({ id }, { selectionSet: ["status", "giftCampaignId", "giftUnits"] })).data ?? null;

// This phone's live (not cancelled) orders that already carry the campaign's gift.
const giftUses = (history: History, campaignId: string, exceptOrderId?: string) =>
  history.filter((h) => h.id !== exceptOrderId && h.status !== "CANCELLED" && h.giftCampaignId === campaignId).length;

// The offer the shop shows, with the jars left. Kept for a few seconds: the banner and the
// checkout ask often. placeOrder itself never uses this copy.
let giftCache: { at: number; rules: GiftRules | null; left: number | null } | null = null;
let lastGiftReconcile = 0;
async function giftNow(): Promise<{ rules: GiftRules; left: number | null } | null> {
  if (!giftCache || Date.now() - giftCache.at > 15_000) {
    const rules = await liveGift();
    let left: number | null = null;
    if (rules && rules.cap != null) {
      let used = await giftsUsed(dynamo, rules.id);
      // Looks used up: first give back the jars of cancelled orders nobody told us about.
      if (used >= rules.cap && Date.now() - lastGiftReconcile > 60_000) {
        lastGiftReconcile = Date.now();
        if (await reconcileGifts(dynamo, rules.id, loadGiftOrder)) used = await giftsUsed(dynamo, rules.id);
      }
      left = Math.max(0, rules.cap - used);
    }
    giftCache = { at: Date.now(), rules, left };
  }
  return giftCache.rules ? { rules: giftCache.rules, left: giftCache.left } : null;
}

// A cancelled order gives its gift jars back to the campaign.
async function releaseGift(o: { id: string; giftCampaignId?: string | null }) {
  if (!countsAgainstCap(o.giftCampaignId)) return;
  giftCache = null;
  await setGiftUnits(dynamo, o.giftCampaignId, o.id, 0, null).catch((err) => console.error("giving the gift back failed", o.id, err));
}

const giftItems = (picks: GiftPick[], campaignId: string) =>
  picks.map((p) => {
    const product = getProduct(p.slug)!;
    return { slug: product.slug, nameAr: product.nameAr, nameEn: product.nameEn, qty: p.qty, price: 0, gift: true, campaignId };
  });

type PlaceOrderEvent = Parameters<Schema["placeOrder"]["functionHandler"]>[0];

// The customer's care answers (customers function, lib/care.ts) kept on the order, and the
// products in it that don't suit them, so the team sees both on the order and in Telegram.
async function careFor(phone: string, slugs: string[]): Promise<{ care: string | null; alert: string | null }> {
  try {
    const { data } = await client.models.Customer.get({ phone });
    if (!data) return { care: null, alert: null };
    const answers = cleanCare({ allergies: data.allergies, diabetes: data.diabetes });
    const conflicts = cartConflicts(slugs, { ...answers, answeredAt: data.careAt ?? null });
    return {
      care: careSummary(answers) || null,
      alert: conflicts.length ? conflicts.map((c) => `${c.nameAr}: ${c.text}`).join("، ") : null,
    };
  } catch (err) {
    console.error("reading care answers failed", (err as Error).message);
    return { care: null, alert: null };
  }
}

async function placeOrderHandler(event: PlaceOrderEvent) {
  const identity = event.identity as AppSyncIdentityCognito | null;
  const callerPhone = await customerPhone(identity);
  if (!identity || !callerPhone) throw new Error("not_signed_in");

  const args = event.arguments;
  // The team placing an order for a customer.
  const isTeam = (identity.groups ?? []).includes("ADMINS");
  const forCustomer = Boolean(String(args.customerPhone ?? "").trim());
  if (forCustomer && !isTeam) throw new Error("forbidden");
  const phone = forCustomer ? normalizeIraqiMobile(String(args.customerPhone)) : callerPhone;
  if (!phone) throw new Error('invalid_fields:{"phone":"رقم الواتساب غير صحيح."}');
  const cashierOrderId = isTeam ? String(args.cashierOrderId ?? "").trim().slice(0, 60) || null : null;
  // Only the team can mark an order prepaid (customer paid the jars already)
  // or free-delivery (ÉLUE covers the fee).
  const paid = isTeam ? Boolean(args.paid) : false;
  // Delivery fee: already paid by the customer, or a gift from ÉLUE (never both).
  const deliveryPaid = isTeam ? Boolean(args.deliveryPaid) : false;
  let freeDelivery = isTeam && !deliveryPaid ? Boolean(args.freeDelivery) : false;
  // How it was paid in advance (Qi Card, ZainCash, other…) and its transaction number.
  // Required whenever the customer prepaid the jars or the delivery fee (a free-jars gift needs no number).
  const rawMethod = String(args.payMethod ?? "").trim().toUpperCase();
  const prepaid = paid || deliveryPaid;
  const payMethod = isTeam && prepaid && ["QI", "ZAINCASH", "OTHER", "GIFT"].includes(rawMethod) ? rawMethod : null;
  const payRef = payMethod && needsPayRef(payMethod) ? String(args.payRef ?? "").trim().slice(0, 80) || null : null;
  // For «دفع آخر»: what it was (e.g. bank transfer).
  const paidNote = isTeam && prepaid ? String(args.paidNote ?? "").trim().slice(0, 120) || null : null;
  if (isTeam && prepaid) {
    if (!payMethod) throw new Error('invalid_fields:{"payMethod":"اختر طريقة الدفع."}');
    if (needsPayRef(payMethod) && !payRef) throw new Error('invalid_fields:{"payRef":"اكتب رقم العملية أو الحوالة."}');
  }
  const slotAccepted = Boolean(args.slotAccepted);
  // The customer pays now with Qi Card (customers only; the team records prepaid orders by hand).
  // Pays on Qi's page: live only while the gateway is on (site.qiGateway); test branches pay
  // in Qi's sandbox (site.qiSandboxOnTest).
  const online =
    !isTeam && (site.qiGateway || (!PRODUCTION && site.qiSandboxOnTest) || site.qiTestPhones.includes(callerPhone)) && Boolean(args.payOnline);
  // Pays by transfer to ÉLUE's Qi Card account (receipt on WhatsApp; the team marks it paid).
  const transfer = !isTeam && !online && Boolean(args.payTransfer);
  const qi = qiFor(PRODUCTION, env as unknown as Record<string, string>);
  if (online && !qi) throw new Error("pay_unavailable");
  const { name, province, area, address } = cleanDelivery({
    name: String(args.name ?? ""),
    province: String(args.province ?? ""),
    area: String(args.area ?? ""),
    address: String(args.address ?? ""),
  });
  const note = String(args.note ?? "").trim().slice(0, 400) || null;
  // Optional second phone number.
  const phone2Raw = String(args.phone2 ?? "").trim();
  const phone2 = phone2Raw ? normalizeIraqiMobile(phone2Raw) : null;
  if (phone2Raw && !phone2) throw new Error('invalid_fields:{"phone2":"الرقم الثاني غير صحيح."}');
  // Baghdad: the delivery period and the wanted day (anything else is ignored).
  const inBaghdad = province === SLOT_PROVINCE;
  const deliverySlot = inBaghdad ? (isSlotKey(args.deliverySlot) ? args.deliverySlot : DEFAULT_SLOT) : null;
  const deliveryDate = inBaghdad ? cleanSlotDate(args.deliveryDate) : null;
  // Team only: an order taken earlier is recorded under its real day (same clock time as now).
  const orderDay = isTeam ? cleanOrderDay(args.orderDate) : null;
  const orderedAt = orderDay && orderDay !== baghdadToday() ? onBaghdadDay(orderDay, new Date()) : null;
  const source = String(args.source ?? "").trim().slice(0, 200) || null;
  // Marketing details from the customer's browser (cleaned: never trusted as is).
  const attribution = cleanAttribution(args.attribution);
  const heardFrom = HEARD_KEYS.has(String(args.heardFrom ?? "")) ? String(args.heardFrom) : null;
  const heardNote = heardFrom ? String(args.heardNote ?? "").trim().slice(0, 100) || null : null;
  const tracking = cleanTracking(args.tracking, (event as unknown as { request?: { headers?: Record<string, string> } }).request?.headers, PRODUCTION);
  // Wholesale (B2B): team only, each jar at the price the team typed, no coupons, credit or gifts.
  const wholesale = isTeam && args.saleType === WHOLESALE;
  const businessName = wholesale ? String(args.businessName ?? "").trim().slice(0, 120) || null : null;
  // Gift jars the customer chose (or the team added), and the campaign they saw.
  const giftPicks = wholesale ? [] : cleanGiftPicks(args.gifts);
  const giftWanted = String(args.giftCampaignId ?? "").trim().slice(0, 80);
  const marketingConsent = isTeam ? null : Boolean(args.marketingConsent);

  let rawItems: unknown = args.items;
  if (typeof rawItems === "string") {
    try {
      rawItems = JSON.parse(rawItems);
    } catch {
      rawItems = [];
    }
  }
  const items = Array.isArray(rawItems) ? (rawItems.slice(0, 10) as (CartItem & { price?: unknown })[]) : [];
  const catalog = await productCatalog();
  // Retail: the site price less the flavor's discount. Wholesale: the team's price (below).
  const { lines } = priceCart(items, wholesale ? MAX_WHOLESALE_QTY : undefined, catalog.price);
  // The price each jar is sold at: the site price, or for wholesale the team's price.
  const unitPrice = new Map<string, number>();
  for (const l of lines) {
    if (!wholesale) {
      unitPrice.set(l.product.slug, l.price);
      continue;
    }
    const typed = cleanUnitPrice(items.find((i) => i?.slug === l.product.slug)?.price);
    if (typed == null) throw new Error(`wholesale_price:${l.product.slug}`);
    unitPrice.set(l.product.slug, typed);
  }
  const priceOf = (slug: string) => unitPrice.get(slug)!;

  const fields = checkDelivery({ name, province, area, address });
  if (Object.keys(fields).length) throw new Error(`invalid_fields:${JSON.stringify(fields)}`);
  if (!lines.length) throw new Error("empty_cart");
  const jars = lines.reduce((n, l) => n + l.qty, 0);
  if (!isTeam && jars > ORDER_RULES.maxJarsPerOrder) throw new Error(`too_many_jars:${ORDER_RULES.maxJarsPerOrder}`);
  // Free delivery for larger orders (products of site.freeDeliveryMinIQD or more, at the prices
  // charged, before a code), unless the fee was prepaid. Wholesale: the team decides the fee.
  if (!wholesale && !deliveryPaid && freeDeliveryFor(lines.reduce((n, l) => n + priceOf(l.product.slug) * l.qty, 0))) freeDelivery = true;

  // Coupon, credit and affiliate campaign. A code that can't be used stops the order with
  // the reason (the checkout already showed it), so nobody pays more than they expected.
  const history = await historyFor(phone);
  // A loyalty reward replaces any discount code: one discount per order.
  const rewardId = wholesale ? "" : String(args.rewardId ?? "").trim();
  let reward: Reward | null = null;
  if (rewardId) {
    reward = (await client.models.Reward.get({ id: rewardId })).data ?? null;
    const balance = (await pointsOf(phone, history)).balance;
    const problem = rewardProblem(reward, { now: new Date(), balance, lines: lines.map((l) => ({ slug: l.product.slug, qty: l.qty, price: priceOf(l.product.slug) })) });
    if (problem) throw new Error(`reward:${rewardProblemText(problem, reward, balance, flavorName)}`);
  }
  const deal = await findDeal({
    couponCode: wholesale || reward ? "" : String(args.couponCode ?? ""),
    ref: wholesale ? "" : String(args.ref ?? ""),
    jars,
    phone,
    history,
    useCredit: !paid && !wholesale,
    owner: forCustomer || isTeam ? null : `${identity.sub}::${identity.username}`,
    appDevice: forCustomer || isTeam ? null : String(args.appDevice ?? "").trim() || null,
  });
  if (reward) deal.coupon = null; // not even the link's code: the reward is the discount
  if (!wholesale && !reward && deal.couponError && normalizeCode(args.couponCode)) throw new Error(`coupon:${deal.couponError}`);
  const rule = reward ? rewardRule(reward) : deal.coupon ? ruleOf(deal.coupon) : null;
  const pricing = priceOrder(
    lines.map((l) => ({ price: priceOf(l.product.slug), qty: l.qty, slug: l.product.slug })),
    rule,
    deal.credit,
  );
  if (!deliveryPaid && pricing.freeDelivery) freeDelivery = true;
  const sponsor = deal.campaign ? (await client.models.Sponsor.get({ id: deal.campaign.sponsorId })).data : null;
  const selfReferral = Boolean(sponsor?.phone && sponsor.phone === phone);
  const commission = deal.campaign && !selfReferral ? commissionFor(jars, pricing.freeJars, deal.campaign.commissionPerJar) : 0;

  // The team may still take an order for a flavor marked sold out (e.g. stock on the way).
  // The Instagram DM bot orders as the team but for a customer: it follows the shop's rules.
  const botOrder = identity.sub === "ig-order";
  const checkStock = !forCustomer || botOrder;
  const missing = checkStock
    ? [...new Set([...lines.map((l) => l.product.slug), ...giftPicks.map((g) => g.slug)])].filter((slug) => !catalog.available(slug))
    : [];
  if (missing.length) throw new Error(`out_of_stock:${missing.join(",")}`);

  const customer = forCustomer ? await ensureCustomer(phone) : null;
  const owner = customer ? customer.owner : `${identity.sub}::${identity.username}`;

  const saveAndNotify = async () => {
    // The gift: every rule is checked again here, and the campaign's jars are taken in one
    // atomic step. A customer's order never fails because of the gift: it is placed without
    // it and they are told why (giftNote). The team gets the reason as an error instead.
    const orderId = randomUUID();
    let gift: { campaignId: string; picks: GiftPick[] } | null = null;
    let giftNote: GiftDrop | null = null;
    if (giftPicks.length) {
      if (isTeam && giftWanted === MANUAL_GIFT) {
        gift = { campaignId: MANUAL_GIFT, picks: giftPicks };
      } else {
        const rules = await liveGift();
        let problem: GiftProblem | "cap" | null = !rules ? "ended" : giftWanted && giftWanted !== rules.id ? "changed" : null;
        if (rules && !problem) {
          problem = giftProblem(rules, { picks: giftPicks, paidJars: jars, phoneUses: giftUses(await historyFor(phone), rules.id) });
        }
        if (rules && !problem) {
          const units = giftPicks.reduce((n, g) => n + g.qty, 0);
          let taken = await setGiftUnits(dynamo, rules.id, orderId, units, rules.cap);
          if (!taken && (await reconcileGifts(dynamo, rules.id, loadGiftOrder))) taken = await setGiftUnits(dynamo, rules.id, orderId, units, rules.cap);
          if (taken) gift = { campaignId: rules.id, picks: giftPicks };
          else problem = "cap";
        }
        giftCache = null;
        if (problem) {
          if (isTeam) throw new Error(`gift:${problem}`);
          giftNote = problem === "product" || problem === "qty" ? "changed" : problem;
          console.log("order placed without its gift:", problem);
        }
      }
    }
    const giftUnits = gift ? gift.picks.reduce((n, g) => n + g.qty, 0) : 0;
    const care = await careFor(phone, [...lines.map((l) => l.product.slug), ...(gift ? gift.picks.map((g) => g.slug) : [])]);
    const createOrder = (number: string) =>
      client.models.Order.create({
      id: orderId,
      orderNumber: number,
      phone,
      name,
      province,
      area,
      address,
      note,
      phone2: phone2 && phone2 !== phone ? phone2 : null,
      source,
      attribution: attribution ? JSON.stringify(attribution) : null,
      creatorRef: creatorRefOf(attribution),
      // From the Instagram DM flow (ManyChat): the ad id or ref the conversation started from.
      sourceRef: isTeam ? String(args.sourceRef ?? "").trim().slice(0, 100) || null : null,
      heardFrom,
      heardNote,
      capi: isTeam ? null : JSON.stringify(tracking),
      items: [
        ...lines.map((l) => ({
          slug: l.product.slug,
          nameAr: l.product.nameAr,
          nameEn: l.product.nameEn,
          qty: l.qty,
          price: priceOf(l.product.slug),
        })),
        ...(gift ? giftItems(gift.picks, gift.campaignId) : []),
      ],
      jars,
      saleType: wholesale ? WHOLESALE : null,
      businessName,
      giftUnits: giftUnits || null,
      giftCampaignId: gift?.campaignId ?? null,
      marketingConsent,
      care: care.care,
      careAlert: care.alert,
      total: pricing.total,
      subtotal: pricing.subtotal,
      discount: pricing.discount || null,
      couponCode: deal.coupon?.code ?? null,
      couponLabel: reward ? rewardTitle(reward, flavorName) : rule ? couponLabel(rule) : null,
      coupon: rule ? JSON.stringify(rule) : null,
      pointsSpent: reward ? reward.points : null,
      rewardId: reward?.id ?? null,
      rewardTitle: reward ? rewardTitle(reward, flavorName) : null,
      cashback: pricing.cashback || null,
      creditUsed: pricing.creditUsed || null,
      campaignId: deal.campaign?.id ?? null,
      campaignSlug: deal.campaign?.slug ?? null,
      sponsorId: deal.campaign?.sponsorId ?? null,
      commission: deal.campaign ? commission : null,
      status: "NEW",
      telegramSent: false,
      cashierOrderId,
      paid,
      paidNote,
      payMethod,
      payRef,
      freeDelivery,
      deliveryPaid,
      slotAccepted: slotAccepted || inBaghdad,
      deliverySlot,
      deliveryDate,
      ...(orderedAt ? { orderedAt } : {}),
      createdBy: forCustomer ? callerPhone : null,
      owner,
      ...(online ? { qiStatus: "CREATED" } : {}),
      ...(transfer ? { payTransfer: true } : {}),
      });
    const created = await (async () => {
      if (deal.coupon && !(await takeCouponUse(deal.coupon.code, deal.coupon.maxUses))) {
        throw new Error(`coupon:${couponProblemText("used_up")}`);
      }
      const number = await nextOrderNumber();
      const saved = await createOrder(number);
      if (!saved.data || saved.errors?.length) {
        console.error("Saving the order failed", JSON.stringify(saved.errors));
        throw new Error("save_failed");
      }
      return { number, order: saved.data };
    })().catch(async (err) => {
      // No order was saved: its gift jars go back to the campaign.
      if (gift) await releaseGift({ id: orderId, giftCampaignId: gift.campaignId });
      throw err;
    });
    const { number, order } = created;
    const total = pricing.total;
    const payAmount = total + (freeDelivery ? 0 : site.deliveryFee);
    return finishOrder(order, number, payAmount, giftNote);
  };

  const finishOrder = async (order: OrderRecord, number: string, payAmount: number, giftNote: GiftDrop | null) => {
    // A brand-new customer's saved details («معلوماتي») start from this order.
    if (customer?.created && owner) {
      const { errors: profileErrors } = await client.models.CustomerProfile.create({ name, province, area, address, owner });
      if (profileErrors?.length) console.error("saving the customer profile failed", JSON.stringify(profileErrors));
    }

    // Paying now: create the Qi payment and send the customer to its page. The team is told
    // only after Qi confirms the payment (see finishPayment).
    if (online && qi) {
      const notificationUrl = await ownUrl();
      const pay = notificationUrl
        ? await createPayment(qi, {
            orderNumber: number,
            amount: payAmount,
            finishUrl: `${siteOrigin()}/order/paid?o=${encodeURIComponent(number)}`,
            notificationUrl,
            name,
            phone,
          })
        : ({ ok: false, error: "no_notification_url" } as const);
      if (!pay.ok || !pay.data.formUrl || !pay.data.paymentId) {
        console.error("Qi payment could not be created", pay.ok ? JSON.stringify(pay.data).slice(0, 300) : pay.error);
        await client.models.Order.update({ id: order.id, status: "CANCELLED", qiStatus: "FAILED" });
        await releaseGift(order);
        throw new Error("pay_failed");
      }
      await client.models.Order.update({ id: order.id, qiPaymentId: pay.data.paymentId });
      return { id: order.id, orderNumber: number, createdAt: order.createdAt, telegramSent: false, payUrl: pay.data.formUrl, giftNote };
    }

    const telegramSent = await notifyTeam(order);
    // Report the purchase to Meta (website orders only; never blocks the order).
    if (!isTeam) await reportPurchase(order, tracking, Date.parse(order.createdAt) || Date.now());
    return { id: order.id, orderNumber: number, createdAt: order.createdAt, telegramSent, payUrl: null, giftNote };
  };

  // Customers ordering for themselves: one order at a time (see lib/order-rules.ts).
  const lockedOwner = forCustomer ? null : owner;
  if (lockedOwner && !(await lockCustomer(lockedOwner))) throw new Error("busy");
  try {
    // Apple's and Google's reviewers (lib/review-login.ts) may order more than once while testing:
    // their orders are test orders that nobody prepares, so the limits don't apply to them.
    if (lockedOwner && !isReviewPhone(phone)) await checkCustomerLimits(lockedOwner, isTeam);
    return await saveAndNotify();
  } finally {
    if (lockedOwner) await unlockCustomer(lockedOwner);
  }
}

// ---- Marketing: where the order came from, and the Meta purchase -----------------

const HEARD_KEYS = new Set(["ig_ad", "ig_page", "creator", "friend", "whatsapp", "other"]);

// The saved campaign details (utm_*, fbclid, referrer, landing page): plain short strings only.
type CleanTouch = Record<string, string | number | Record<string, string | number>>;

function cleanTouch(a: Record<string, unknown>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, max] of [["utm_source", 80], ["utm_medium", 80], ["utm_campaign", 80], ["utm_content", 80], ["utm_term", 80], ["fbclid", 300], ["ref", 80], ["referrer", 200], ["landing", 300]] as const) {
    const v = a[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, max);
  }
  if (typeof a.at === "number" && Number.isFinite(a.at)) out.at = a.at;
  return out;
}

function cleanAttribution(raw: unknown): CleanTouch | null {
  let a: Record<string, unknown> = {};
  try {
    a = typeof raw === "string" ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return null;
  }
  const out: CleanTouch = cleanTouch(a);
  if (a.first && typeof a.first === "object") {
    const first = cleanTouch(a.first as Record<string, unknown>);
    if (Object.keys(first).length) out.first = first;
  }
  return Object.keys(out).length ? out : null;
}

// The creator behind a ?ref=<creator> link (latest touch, else first touch): a short lowercase slug.
function creatorRefOf(attribution: CleanTouch | null): string | null {
  const first = attribution?.first as Record<string, string> | undefined;
  const raw = String(attribution?.ref ?? first?.ref ?? "").toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 60);
  return raw || null;
}

// IPv4 -> a.b.c.0, IPv6 -> first three groups: enough to tell networks apart, not people.
function ipPrefix(ip: string | undefined): string {
  if (!ip) return "";
  if (ip.includes(":")) return ip.split(":").slice(0, 3).join(":") + "::";
  const p = ip.split(".");
  return p.length === 4 ? `${p[0]}.${p[1]}.${p[2]}.0` : "";
}

function parseTracking(raw: string | null | undefined): Tracking {
  try {
    return raw ? (JSON.parse(raw) as Tracking) : {};
  } catch {
    return {};
  }
}

// A test order (source has "test=") is never reported to Meta.
const isTestOrder = (o: { source?: string | null }) => /(^|\s|&)test=/.test(o.source ?? "");

// Purchase → Meta Conversions API, with a time limit (the order is already saved).
async function reportPurchase(order: OrderRecord, tracking: Tracking, atMs: number): Promise<void> {
  if (isTestOrder(order) || isReviewPhone(order.phone)) return;
  // Orders from the App Store app are not sent to Meta: Apple counts that as tracking, which needs
  // its tracking-permission prompt (the app's privacy label says ÉLUE doesn't track).
  if (/ELUEApp\//.test(tracking.ua ?? "")) return;
  await sendPurchase(
    {
      orderNumber: order.orderNumber,
      phone: order.phone,
      name: order.name,
      province: order.province,
      items: (order.items ?? []) as { slug: string; qty: number; price: number; gift?: boolean | null }[],
      jars: order.jars,
      total: order.total,
      freeDelivery: order.freeDelivery,
    },
    tracking,
    { production: PRODUCTION, atMs },
  );
}

// ---- Telling the team about an order ------------------------------------------

type OrderRecord = Schema["Order"]["type"];

// Telegram, the Eatix cashier copy and the customer's WhatsApp confirmation. Used when an
// order is placed, or (Qi Card) when its payment is confirmed. Returns whether Telegram got it.
async function notifyTeam(order: OrderRecord): Promise<boolean> {
  // The team's phones (web push) are notified alongside everything below, and the customer's
  // own phone if they turned notifications on.
  const pushing = Promise.all([pushToTeam(newOrderPush(order)), pushToCustomer(order)]);
  const previous = await client.models.Order.listOrderByPhone({ phone: order.phone }, { limit: 2, selectionSet: ["id"] });
  const returning = (previous.data ?? []).some((o) => o.id !== order.id);
  const sold = paidLines(order.items);
  const { lines: priced } = priceCart(sold.map((i) => ({ slug: i.slug, qty: i.qty })), MAX_WHOLESALE_QTY);
  const lines = priced.map((l) => {
    const price = sold.find((i) => i.slug === l.product.slug)?.price ?? l.product.price;
    return { ...l, subtotal: price * l.qty };
  });
  // An app reviewer's order (lib/review-login.ts): the team sees it, marked, and nothing else happens.
  const review = isReviewPhone(order.phone);
  const built = buildOrderMessage({
    orderNumber: order.orderNumber,
    time: baghdadTime(new Date(order.createdAt)),
    lines,
    gifts: giftLines(order.items).map((i) => ({ nameEn: i.nameEn, qty: i.qty })),
    giftManual: order.giftCampaignId === MANUAL_GIFT,
    total: order.total,
    name: order.name,
    phone: order.phone,
    province: order.province ?? "",
    area: order.area ?? "",
    address: order.address,
    note: order.note ?? null,
    phone2: order.phone2 ?? null,
    deliverySlot: order.deliverySlot ?? null,
    deliveryDate: order.deliveryDate ?? null,
    source: order.source ?? null,
    returning,
    createdBy: order.createdBy ?? null,
    cashierOrderId: order.cashierOrderId ?? null,
    wholesale: isWholesale(order),
    businessName: order.businessName ?? null,
    paid: Boolean(order.paid),
    paidNote: order.paidNote ?? null,
    payMethod: order.payMethod ?? null,
    payRef: order.payRef ?? null,
    freeDelivery: Boolean(order.freeDelivery),
    deliveryPaid: Boolean(order.deliveryPaid),
    payTransfer: Boolean(order.payTransfer),
    subtotal: order.subtotal ?? null,
    discount: order.discount ?? null,
    creditUsed: order.creditUsed ?? null,
    couponCode: order.couponCode ?? null,
    couponLabel: order.couponLabel ?? null,
    rewardTitle: order.rewardTitle ? `${order.rewardTitle} · ${order.pointsSpent ?? 0} نقطة` : null,
    cashback: order.cashback ?? null,
    campaignSlug: order.campaignSlug ?? null,
    care: order.care ?? null,
    careAlert: order.careAlert ?? null,
  });
  const message = review ? `🧪 طلب تجريبي من مراجعة متجر التطبيقات (Apple/Google): لا تجهزوه ولا ترسلوه.\n\n${built}` : built;
  // The dev copy never messages the team's Telegram group.
  const telegramSent = PRODUCTION && site.telegramAlerts ? await sendToTelegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID, message) : false;
  if (!PRODUCTION) console.log("DEV order, Telegram skipped:\n" + message);
  if (telegramSent) await client.models.Order.update({ id: order.id, telegramSent: true });

  // Copy of the order to Eatix (cashier device). Best effort: a failure is
  // recorded on the order (retry on /admin) and never blocks the order.
  if (review) {
    await pushing;
    return telegramSent;
  }
  try {
    const r = PRODUCTION
      ? await sendOrder(eatixCfg, toEatixOrder(order as Parameters<typeof toEatixOrder>[0]))
      : ({ ok: true, eatixId: `DEV${Date.now()}` } as const);
    const { errors: eErrors } = await client.models.Order.update({ id: order.id, ...eatixFields(r, !PRODUCTION) });
    if (eErrors?.length) console.error("saving the Eatix result failed", JSON.stringify(eErrors));
    if (!r.ok && r.error !== "disabled") console.error("Eatix push failed", r.error);
  } catch (err) {
    console.error("Eatix push crashed", err);
  }

  // A customer who placed their own order gets a WhatsApp confirmation (orders the team enters are not).
  // Live only, best effort: it never blocks or fails the order.
  if (!order.createdBy && PRODUCTION) {
    const r = await sendOrderConfirmation({ apiKey: env.OTPIQ_API_KEY, phone: order.phone, name: order.name, orderNumber: order.orderNumber, origin: "https://elue-iq.com" });
    if (!r.sent && r.reason !== "not_configured") console.error("order confirmation not sent:", r.reason);
  } else if (!order.createdBy) {
    console.log("DEV order, WhatsApp confirmation skipped");
  }
  await pushing;
  return telegramSent;
}

// ---- Team notifications (web push) -----------------------------------------------
// Every phone that turned them on in the admin app (PushSub). Each copy of the site (live,
// dev) has its own list, so the test copy only reaches phones that turned it on there.
// Best effort: never throws.
async function pushTargets(endpoint?: string) {
  const { data } = endpoint
    ? await client.models.PushSub.listPushSubByEndpoint({ endpoint })
    : await client.models.PushSub.list({ limit: 500 });
  return (data ?? []).map((s) => ({ id: s.id, endpoint: s.endpoint, p256dh: s.p256dh, authKey: s.authKey }));
}

async function pushToTeam(msg: PushMessage, endpoint?: string) {
  try {
    const targets = await pushTargets(endpoint);
    if (!targets.length) return { sent: 0, failed: 0, gone: [] as string[], none: true };
    const r = await sendPush(targets, msg);
    // Phones that turned notifications off or were reset: forget them.
    await Promise.all(r.gone.map((id) => client.models.PushSub.delete({ id }).catch(() => null)));
    return r;
  } catch (err) {
    console.error("push to team crashed", (err as Error).message);
    return { sent: 0, failed: 1, gone: [] as string[] };
  }
}

// The customer's own phones (CustomerPush, saved from «حسابي»): «we got your order». Best effort.
async function pushToCustomer(order: OrderRecord) {
  try {
    if (!order.owner || order.createdBy) return; // team-entered orders: the customer is not on the site
    const targets = (await customerPhones(order.owner)).map((s) => ({ id: s.id, endpoint: s.endpoint, p256dh: s.p256dh, authKey: s.authKey }));
    if (!targets.length) return;
    const r = await sendPush(targets, {
      title: "استلمنا طلبك",
      body: `رقم الطلب ${order.orderNumber}. نخبرك عند خروجه للتوصيل.`,
      url: `/account?order=${encodeURIComponent(order.orderNumber)}`,
      tag: `order-${order.orderNumber}`,
    });
    console.log("order push to customer", order.orderNumber, JSON.stringify({ phones: targets.length, sent: r.sent, failed: r.failed, gone: r.gone.length }));
    await Promise.all(r.gone.map((id) => client.models.CustomerPush.delete({ id }).catch(() => null)));
  } catch (err) {
    console.error("push to customer crashed", (err as Error).message);
  }
}

// A customer's id (Cognito sub) from an owner value ("sub::username", or just "sub").
const subOf = (owner: string | null | undefined) => String(owner ?? "").split("::")[0];

// All the phones saved for a customer (by the plain ownerSub; also the owner field, for rows
// saved before ownerSub existed).
async function customerPhones(owner: string) {
  const sub = subOf(owner);
  const [a, b] = await Promise.all([
    client.models.CustomerPush.listCustomerPushByOwnerSub({ ownerSub: sub }, { limit: 20 }),
    owner.includes("::") ? client.models.CustomerPush.listCustomerPushByOwner({ owner }, { limit: 20 }) : Promise.resolve({ data: [] }),
  ]);
  const seen = new Map<string, NonNullable<NonNullable<typeof a.data>[number]>>();
  for (const r of [...(a.data ?? []), ...(b.data ?? [])]) if (r && !seen.has(r.id)) seen.set(r.id, r);
  return [...seen.values()];
}

async function hasPush(owner: string): Promise<boolean> {
  return (await customerPhones(owner)).length > 0;
}

const appGiftOn = () => !PRODUCTION || site.appGift.enabled;

// The app gift's hard rules (site.appGift):
// 1. the order comes from the installed app: it sends this phone's notification address;
// 2. that phone's notifications work: the gift notification was accepted for it (giftSentAt),
//    and it belongs to this customer (a phone saved before sign-in is linked here);
// 3. within `days` of the customer's first gift (kept per WhatsApp number: reinstalling the
//    app never restarts it). «Once per customer» is the coupon's own rule (perCustomer 1).
// The Android app (Google Play) follows these rules too: with notifications on it sends its
// "fcm:<token>" address; without, "android-app:<visitor id>", which gets no gift (no_push).
// The iPhone app (App Store) sends "ios-app:<visitor id>": Apple doesn't allow a reward for
// turning notifications on (App Review Guideline 3.2.2), so there the gift is for ordering
// from the app (lib/app-push.ts, native/src/lib/orders.ts).
type AppGiftProblem = "not_app" | "no_push" | "expired";
const STORE_APP = /^ios-app:/;
const ANDROID_NO_PUSH = /^android-app:/;
const APP_GIFT_MS = site.appGift.days * 24 * 60 * 60 * 1000;
const APP_GIFT_TEXT: Record<AppGiftProblem, string> = {
  not_app: "التوصيل المجاني هدية لمن ينزّل تطبيق ÉLUE ويفعّل الإشعارات. الطلب لازم يكون من التطبيق: elue-iq.com/app.",
  no_push: "فعّلوا إشعارات تطبيق ÉLUE حتى ينطبق التوصيل المجاني.",
  expired: `انتهت هدية التوصيل المجاني. كانت صالحة ${site.appGift.days === 2 ? "ليومين" : `${site.appGift.days} أيام`} من تفعيل الإشعارات.`,
};

async function appGiftStart(phone: string): Promise<number | null> {
  const { data, errors } = await client.models.AppGift.get({ phone });
  if (errors?.length) console.error("reading the app gift failed", JSON.stringify(errors).slice(0, 500));
  return data?.startedAt ? Date.parse(data.startedAt) : null;
}

async function appGiftProblem(owner: string | null, device: string | null, phone: string | null): Promise<AppGiftProblem | null> {
  if (!device) return "not_app";
  if (ANDROID_NO_PUSH.test(device)) return "no_push";
  let start: number;
  if (STORE_APP.test(device)) {
    // The App Store app: Apple doesn't allow a reward for turning on notifications (guideline
    // 3.2.2), so there the gift is for ordering from the app, without notifications. The proof is
    // the app's first open (AppStart, saved by appGiftStatus, which only the installed app calls).
    const opened = await appStartOf(device.replace(STORE_APP, ""));
    if (opened === null) return "not_app";
    start = opened;
  } else {
    const { data, errors } = await client.models.CustomerPush.listCustomerPushByEndpoint({ endpoint: device }, { limit: 5 });
    if (errors?.length) console.error("reading the app phone failed", JSON.stringify(errors).slice(0, 500));
    const row = (data ?? []).find(Boolean);
    if (!row?.giftSentAt) return "no_push";
    const rowSub = row.ownerSub || subOf(row.owner);
    if (owner && rowSub && rowSub !== subOf(owner)) return "no_push"; // another account's phone
    if (owner && !row.ownerSub) {
      const { errors } = await client.models.CustomerPush.update({ id: row.id, owner, ownerSub: subOf(owner) });
      if (errors?.length) console.error("linking the app phone failed", JSON.stringify(errors));
    }
    // The clock started when this app first opened (AppStart), or at the latest when its gift
    // notification was accepted; for a customer, the earliest of all their phones (AppGift).
    start = Date.parse(row.giftSentAt);
    const opened = await appStartOf(row.visitor);
    if (opened !== null) start = Math.min(start, opened);
  }
  if (phone) {
    const kept = await appGiftStart(phone);
    if (kept !== null) start = Math.min(start, kept);
    else {
      // The customer's first gift: the earliest of their phones.
      if (owner)
        for (const r of await customerPhones(owner)) {
          if (r.giftSentAt) start = Math.min(start, Date.parse(r.giftSentAt));
          const o = await appStartOf(r.visitor);
          if (o !== null) start = Math.min(start, o);
        }
      const { errors } = await client.models.AppGift.create({ phone, startedAt: new Date(start).toISOString() });
      if (errors?.length) console.error("saving the app gift start failed", JSON.stringify(errors));
    }
  }
  return Date.now() - start > APP_GIFT_MS ? "expired" : null;
}

// When an installed app first opened (customers function, appGiftStatus).
async function appStartOf(visitor: string | null | undefined): Promise<number | null> {
  if (!visitor) return null;
  const { data } = await client.models.AppStart.get({ visitor });
  return data?.startedAt ? Date.parse(data.startedAt) : null;
}

// The customer already ordered with the app gift (not cancelled): it was once only.
async function appGiftUsed(phone: string): Promise<boolean> {
  const { data } = await client.models.Order.listOrderByPhone({ phone }, { limit: 200, selectionSet: ["couponCode", "status"] });
  return (data ?? []).some((o) => o && o.couponCode === site.appGift.code && o.status !== "CANCELLED");
}

// The app gift's coupon (free delivery, once per customer), made the first time it is needed.
async function ensureAppCoupon(): Promise<{ code: string; title: string }> {
  const code = site.appGift.code;
  const { data: existing } = await client.models.Coupon.get({ code });
  if (!existing) {
    const { errors } = await client.models.Coupon.create({
      code,
      title: "هدية تفعيل إشعارات التطبيق",
      kind: "FREE_DELIVERY",
      perCustomer: 1,
      active: true,
    });
    if (errors?.length) console.error("creating the app gift coupon failed", JSON.stringify(errors));
  }
  return { code, title: site.appGift.title };
}

// appGift: the thank-you for turning on notifications: a one-use code (free delivery on the next
// order; «once per customer» is the coupon's own rule). Only for a customer whose phone is saved.
async function appGift(event: { identity: unknown }) {
  const identity = event.identity as AppSyncIdentityCognito | null;
  if (!identity?.sub || !identity.username) throw new Error("not_signed_in");
  if (!appGiftOn()) return JSON.stringify({ code: null, reason: "off" });
  if (!(await hasPush(`${identity.sub}::${identity.username}`))) return JSON.stringify({ code: null, reason: "no_push" });
  return JSON.stringify(await ensureAppCoupon());
}

// Push services browsers use (Chrome/Android, Safari/iPhone, Firefox, Edge). Anything else is refused.
const PUSH_HOST = /^(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/i;

// appSubscribe: saves this phone's notifications. A visitor who isn't signed in is saved without an
// account (ÉLUE can still reach the phone); the same phone signed in later is linked to the account.
async function appSubscribe(event: {
  identity: unknown;
  arguments: { endpoint: string; p256dh: string; authKey: string; device?: string | null; installed?: boolean | null; visitor?: string | null };
}) {
  const a = event.arguments;
  const visitor = /^[A-Za-z0-9-]{8,64}$/.test(String(a.visitor ?? "")) ? String(a.visitor) : null;
  const endpoint = String(a.endpoint ?? "").trim();
  // The iPhone app from the App Store saves its APNs token as "apns:<token>" (lib/native-push.ts).
  // The Android app from Google Play saves its FCM token as "fcm:<token>".
  const native = isApnsEndpoint(endpoint) || isFcmEndpoint(endpoint);
  let host = "";
  try {
    const u = new URL(endpoint);
    host = u.protocol === "https:" ? u.hostname : "";
  } catch {}
  const nativeOk = isApnsEndpoint(endpoint) ? apnsTokenOk(endpoint.slice("apns:".length)) : fcmTokenOk(endpoint.slice("fcm:".length));
  if (native ? !nativeOk : !host || !PUSH_HOST.test(host) || endpoint.length > 1000) throw new Error("bad_endpoint");
  const p256dh = String(a.p256dh ?? "").trim().slice(0, 200);
  const authKey = String(a.authKey ?? "").trim().slice(0, 100);
  if (!p256dh || !authKey) throw new Error("bad_keys");
  const device = String(a.device ?? "").trim().slice(0, 30) || null;
  const identity = event.identity as AppSyncIdentityCognito | null;
  if ((identity?.groups ?? []).includes("ADMINS")) return JSON.stringify({ ok: false, reason: "team" });
  const owner = identity?.sub && identity.username ? `${identity.sub}::${identity.username}` : null;

  const { data: rows } = await client.models.CustomerPush.listCustomerPushByEndpoint({ endpoint }, { limit: 10 });
  const [row, ...extra] = rows ?? [];
  let saved: { id: string; giftSentAt?: string | null } | null = row ?? null;
  if (row) {
    const update: Record<string, string | null> = {};
    if (owner && row.ownerSub !== subOf(owner)) {
      update.owner = owner;
      update.ownerSub = subOf(owner);
    }
    if (row.p256dh !== p256dh) update.p256dh = p256dh;
    if (row.authKey !== authKey) update.authKey = authKey;
    if (device && row.device !== device) update.device = device;
    if (visitor && row.visitor !== visitor) update.visitor = visitor;
    if (Object.keys(update).length) {
      const { errors } = await client.models.CustomerPush.update({ id: row.id, ...update });
      if (errors?.length) console.error("updating a customer push failed", JSON.stringify(errors));
    }
    await Promise.all(extra.map((x) => client.models.CustomerPush.delete({ id: x.id })));
  } else {
    const { data: made, errors } = await client.models.CustomerPush.create({
      endpoint,
      p256dh,
      authKey,
      device,
      ...(visitor ? { visitor } : {}),
      ...(owner ? { owner, ownerSub: subOf(owner) } : {}),
    });
    if (errors?.length || !made) {
      console.error("saving a customer push failed", JSON.stringify(errors));
      throw new Error("save_failed");
    }
    saved = made;
  }
  // The gift arrives as a notification, once per phone, only in the installed app, while its
  // clock (48 h from the app's first open; the customer's earliest phone) is still running and it
  // was never used. The push service accepting it is the proof that notifications work (a
  // made-up address is refused), so the gift needs it (appGiftProblem).
  let giftSent = Boolean(saved?.giftSentAt);
  let expired = false;
  // Also in the Android app (fcm:). Not in the App Store app (apns:): Apple doesn't allow a reward
  // for turning notifications on; its gift comes from ordering in the app instead (appGiftProblem).
  if (appGiftOn() && a.installed && saved && !saved.giftSentAt && !isApnsEndpoint(endpoint)) {
    const phone = owner ? await customerPhone(identity) : null;
    const starts = [Date.now(), await appStartOf(visitor), phone ? await appGiftStart(phone) : null].filter((n): n is number => n !== null);
    const endsAt = Math.min(...starts) + APP_GIFT_MS;
    expired = endsAt <= Date.now();
    const used = phone ? await appGiftUsed(phone) : false;
    if (!expired && !used) {
      const gift = await ensureAppCoupon();
      const hours = Math.max(1, Math.floor((endsAt - Date.now()) / 3600_000));
      const r = await sendPush([{ id: saved.id, endpoint, p256dh, authKey }], {
        title: "هديتكم من ÉLUE",
        body: `${gift.title} على طلبكم من التطبيق. باقي ${hours} ساعة.`,
        url: `/?coupon=${encodeURIComponent(gift.code)}`,
        tag: "app-gift",
      });
      giftSent = r.sent > 0;
      if (giftSent) await client.models.CustomerPush.update({ id: saved.id, giftSentAt: new Date().toISOString() });
      else console.error("app gift notification not sent", JSON.stringify(r));
    }
  }
  return JSON.stringify({ ok: true, linked: Boolean(owner), giftSent, expired, days: site.appGift.days });
}

// pushTest: «تجربة» in the admin app sends one notification to that phone.
async function pushTest(event: { arguments: { endpoint: string } }) {
  const r = await pushToTeam(
    { title: "إشعارات ÉLUE شغّالة", body: "هيج راح توصلكم الطلبات الجديدة على هذا الجهاز.", url: "/admin", tag: "test" },
    event.arguments.endpoint,
  );
  return JSON.stringify(r);
}

// ---- Qi Card payments -----------------------------------------------------------

const lambdaClient = new LambdaClient({});
const siteOrigin = () => (PRODUCTION ? "https://elue-iq.com" : "https://dev.dqa1y51n2g520.amplifyapp.com");

// This function's own public address (where Qi sends its signed notification).
let cachedUrl = "";
async function ownUrl(): Promise<string> {
  if (cachedUrl) return cachedUrl;
  try {
    const r = await lambdaClient.send(new GetFunctionUrlConfigCommand({ FunctionName: process.env.AWS_LAMBDA_FUNCTION_NAME }));
    cachedUrl = r.FunctionUrl ?? "";
  } catch (err) {
    console.error("own function url lookup failed", err);
  }
  return cachedUrl;
}

// Exactly-once guard: the first caller to claim an order's payment result does the work.
async function claimPayment(orderNumber: string): Promise<boolean> {
  try {
    await dynamo.send(
      new PutItemCommand({
        TableName: process.env.COUNTERS_TABLE,
        Item: { id: { S: `qipaid#${orderNumber}` }, at: { N: String(Date.now()) } },
        ConditionExpression: "attribute_not_exists(id)",
      }),
    );
    return true;
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false;
    throw err;
  }
}

// Applies Qi's verdict on an order's payment. SUCCESS: the order is paid (jars + delivery fee),
// then the team is told. FAILED: the order is cancelled. Anything else changes nothing yet.
async function finishPayment(order: OrderRecord, p: QiPayment): Promise<{ status: string; paid: boolean }> {
  if (order.paid) return { status: "SUCCESS", paid: true };
  const expected = order.total + (order.freeDelivery ? 0 : site.deliveryFee);
  const outcome = qiOutcome(p);
  if (outcome === "paid") {
    if (Number(p.amount ?? 0) < expected) {
      console.error("Qi amount is lower than the order", order.orderNumber, p.amount, expected);
      return { status: "CREATED", paid: false };
    }
    if (!(await claimPayment(order.orderNumber))) return { status: "SUCCESS", paid: true };
    const { data: updated, errors } = await client.models.Order.update({
      id: order.id,
      paid: true,
      deliveryPaid: !order.freeDelivery,
      payMethod: "QI",
      payRef: p.paymentId ?? order.qiPaymentId ?? null,
      qiStatus: "SUCCESS",
    });
    if (!updated || errors?.length) {
      console.error("saving the paid order failed", order.orderNumber, JSON.stringify(errors));
      throw new Error("save_failed");
    }
    await notifyTeam(updated);
    // The payment is confirmed: this is the purchase (once, thanks to claimPayment).
    if (updated.capi) await reportPurchase(updated, parseTracking(updated.capi), Date.now());
    return { status: "SUCCESS", paid: true };
  }
  if (outcome === "failed") {
    if (order.status === "NEW") {
      await client.models.Order.update({ id: order.id, status: "CANCELLED", qiStatus: "FAILED" });
      await releaseGift(order);
    }
    return { status: "FAILED", paid: false };
  }
  return { status: "CREATED", paid: false };
}

// Qi's notification (function URL): checked by its signature before anything is changed.
type UrlEvent = {
  requestContext: { http: { method: string } };
  headers?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
};

async function qiNotification(event: UrlEvent) {
  const reply = (statusCode: number, body: unknown) => ({ statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (event.requestContext.http.method !== "POST") return reply(405, { ok: false });
  let body: QiPayment;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
    body = JSON.parse(raw) as QiPayment;
  } catch {
    return reply(400, { ok: false });
  }
  if (!body.paymentId) return reply(400, { ok: false });
  const { data } = await client.models.Order.listOrderByQiPaymentId({ qiPaymentId: body.paymentId }, { limit: 1 });
  const order = data?.[0];
  if (!order) {
    console.error("Qi notification for an unknown payment", body.paymentId);
    return reply(200, { ok: true, ignored: true });
  }
  // Signed by Qi: use it as sent. Not verified (another key, or not from Qi): ignore its body
  // and ask Qi for the payment's status ourselves. Either way Qi gets 200, so it stops resending.
  const signature = event.headers?.["x-signature"] ?? event.headers?.["X-Signature"] ?? "";
  let verdict: QiPayment = body;
  if (!verifyNotification(body, signature)) {
    const qi = qiFor(PRODUCTION, env as unknown as Record<string, string>);
    const r = qi ? await getPaymentStatus(qi, body.paymentId) : null;
    if (!r?.ok) {
      console.error("Qi notification not verified and the status check failed", body.paymentId, r?.error ?? "no_config");
      return reply(503, { ok: false }); // Qi sends it again later
    }
    console.log("Qi notification not verified by signature; used Qi's status instead", body.paymentId, r.data.status);
    verdict = r.data;
  }
  console.log("Qi notification", order.orderNumber, qiSummary(verdict));
  const result = await finishPayment(order, verdict);
  return reply(200, { ok: true, ...result });
}

// qiCheck (team only): which of the stored Qi values does Qi accept? Prints answers, never values.
async function qiCheck(event: { identity: unknown; arguments?: { host?: string; finishUrl?: string; notificationUrl?: string; pairs?: [string, string][]; raw?: { finishUrl: string; notificationUrl: string; username?: string } } }) {
  const identity = event.identity as AppSyncIdentityCognito | null;
  if (!(identity?.groups ?? []).includes("ADMINS")) throw new Error("forbidden");
  const stored = qiConfig(env as unknown as Record<string, string>);
  if (!stored) return JSON.stringify({ error: "stored Qi values incomplete" });
  // Optional: try the stored login against another Qi host (only *.qi.iq), e.g. api.qi.iq.
  const asked = String(event.arguments?.host ?? "").trim().replace(/\/api\/v1\/?$/, "").replace(/\/$/, "");
  if (asked) {
    if (!/^https:\/\/[a-z0-9.-]+\.qi\.iq$/i.test(asked)) return JSON.stringify({ error: "host must be https://*.qi.iq" });
    stored.host = asked;
  }
  // Optional: the docs' exact Create Payment request, raw answer (an accepted payment stays open to pay).
  const raw = event.arguments?.raw;
  if (raw?.finishUrl && raw?.notificationUrl) {
    const cfg = raw.username ? { ...stored, username: String(raw.username) } : stored;
    return JSON.stringify(await qiRawCreate(cfg, String(raw.finishUrl), String(raw.notificationUrl)));
  }
  // Optional: several [finishUrl, notificationUrl] pairs at once (accepted test payments are cancelled).
  const pairs = Array.isArray(event.arguments?.pairs) ? event.arguments!.pairs!.slice(0, 12) : [];
  if (pairs.length) {
    const res: Record<string, string> = { host: stored.host };
    for (const [f, n] of pairs) res[`${f} | ${n}`] = await qiUrlTest(stored, String(f), String(n));
    return JSON.stringify(res);
  }
  // Optional: does Qi accept these two addresses for our terminal? (creates one unpaid 1,000 IQD payment)
  const fin = String(event.arguments?.finishUrl ?? "").trim();
  const note = String(event.arguments?.notificationUrl ?? "").trim();
  if (fin && note) {
    const r = await createPayment(stored, { orderNumber: "URLTEST", amount: 1000, finishUrl: fin, notificationUrl: note, name: "URL test", phone: "9647000000000" });
    return JSON.stringify({ host: stored.host, finishUrl: fin, notificationUrl: note, result: r.ok ? "accepted" : r.error.slice(0, 200) });
  }
  const host = stored.host;
  const out: Record<string, string> = { host };
  out["stored login + stored terminal"] = await qiProbe(stored);
  out["stored login + sandbox terminal"] = await qiProbe({ ...stored, terminalId: QI_SANDBOX.terminalId });
  out["sandbox login + stored terminal"] = await qiProbe({ ...QI_SANDBOX, host, terminalId: stored.terminalId });
  out["sandbox login + sandbox terminal (control)"] = await qiProbe({ ...QI_SANDBOX, host });
  return JSON.stringify(out);
}

// qiConfirm (the customer is back from Qi's page): asks Qi for the payment's status.
async function qiConfirm(event: { identity: unknown; arguments: { orderNumber: string } }) {
  const identity = event.identity as AppSyncIdentityCognito | null;
  if (!identity?.sub || !identity.username) throw new Error("not_signed_in");
  const owner = `${identity.sub}::${identity.username}`;
  const orderNumber = String(event.arguments.orderNumber ?? "").trim();
  const { data } = await client.models.Order.listOrderByOwner({ owner }, { limit: 200 });
  const order = (data ?? []).find((o) => o.orderNumber === orderNumber);
  if (!order) throw new Error("order_not_found");
  if (order.paid) return { orderNumber, status: "SUCCESS", paid: true };
  if (order.qiStatus !== "CREATED" || !order.qiPaymentId) return { orderNumber, status: order.qiStatus ?? "FAILED", paid: false };
  const qi = qiFor(PRODUCTION, env as unknown as Record<string, string>);
  if (!qi) throw new Error("pay_unavailable");
  const r = await getPaymentStatus(qi, order.qiPaymentId);
  if (!r.ok) {
    console.error("Qi status check failed", r.error);
    return { orderNumber, status: "CREATED", paid: false };
  }
  if (qiOutcome(r.data) !== "pending") console.log("Qi status", orderNumber, qiSummary(r.data));
  const result = await finishPayment(order, r.data);
  return { orderNumber, ...result };
}

// ---- Checkout price, affiliate visits ---------------------------------------------

type QuoteArgs = {
  items: unknown;
  couponCode?: string | null;
  ref?: string | null;
  province?: string | null;
  phone?: string | null;
  rewardId?: string | null;
  appDevice?: string | null;
};

async function quote(event: { identity: unknown; arguments: QuoteArgs }) {
  const identity = event.identity as AppSyncIdentityCognito | null;
  const isTeam = Boolean(identity && (identity.groups ?? []).includes("ADMINS"));
  const phone =
    isTeam && event.arguments.phone
      ? normalizeIraqiMobile(String(event.arguments.phone))
      : isTeam
        ? null
        : identity && "sub" in identity
          ? await customerPhone(identity)
          : null;
  let rawItems: unknown = event.arguments.items;
  if (typeof rawItems === "string") {
    try {
      rawItems = JSON.parse(rawItems);
    } catch {
      rawItems = [];
    }
  }
  const catalog = await productCatalog();
  const { lines } = priceCart(Array.isArray(rawItems) ? (rawItems.slice(0, 10) as CartItem[]) : [], undefined, catalog.price);
  const jars = lines.reduce((n, l) => n + l.qty, 0);
  const history = phone ? await historyFor(phone) : null;
  // Loyalty: the customer's balance and every live reward, with whether it works on this cart.
  const points = phone && history ? await pointsOf(phone, history) : null;
  const cartLines = lines.map((l) => ({ slug: l.product.slug, qty: l.qty, price: l.price }));
  const now = new Date();
  const rewards = points
    ? (await liveRewards()).map((r) => {
        const problem = rewardProblem(r, { now, balance: points.balance, lines: cartLines });
        return {
          id: r.id,
          title: rewardTitle(r, flavorName),
          points: r.points,
          kind: r.kind,
          ok: !problem,
          reason: problem ? rewardProblemText(problem, r, points.balance, flavorName) : null,
        };
      })
    : [];
  const wanted = String(event.arguments.rewardId ?? "").trim();
  const reward = wanted ? rewards.find((r) => r.id === wanted) ?? null : null;
  const rewardRow = reward?.ok ? (await client.models.Reward.get({ id: reward.id })).data : null;
  const deal = await findDeal({
    couponCode: rewardRow ? "" : String(event.arguments.couponCode ?? ""),
    ref: String(event.arguments.ref ?? ""),
    jars,
    phone,
    history,
    useCredit: true,
    owner: !isTeam && identity && "sub" in identity && identity.sub ? `${identity.sub}::${identity.username}` : null,
    appDevice: isTeam ? null : String(event.arguments.appDevice ?? "").trim() || null,
  });
  if (rewardRow) deal.coupon = null;
  const rule = rewardRow ? rewardRule(rewardRow) : deal.coupon ? ruleOf(deal.coupon) : null;
  const p = priceOrder(lines.map((l) => ({ price: l.price, qty: l.qty, slug: l.product.slug })), rule, deal.credit);
  // The gift offer for this cart: shown while jars are left; the customer's own limit is
  // checked once we know their number.
  const offer = await giftNow().catch((err) => (console.error("gift offer failed", err), null));
  let gift: GiftQuote | null = null;
  if (offer && offer.rules.products.length && (offer.left == null || offer.left > 0)) {
    const r = offer.rules;
    const reason = jars < r.minPaidJars ? "min_jars" : history && giftUses(history, r.id) >= r.perPhone ? "limit" : null;
    gift = { ...offerOf(r), perOrder: offer.left == null ? r.perOrder : Math.min(r.perOrder, offer.left), eligible: !reason, reason };
  }
  return JSON.stringify({
    ...p,
    gift,
    deliveryFee: p.freeDelivery ? 0 : site.deliveryFee,
    pay: p.total + (p.freeDelivery ? 0 : site.deliveryFee),
    credit: deal.credit,
    points: points ? { balance: points.balance, pending: points.pending } : null,
    rewards,
    reward: wanted ? (reward ? { id: reward.id, title: reward.title, points: reward.points, ok: reward.ok, error: reward.reason } : { id: wanted, ok: false, error: "هذه المكافأة غير متاحة حالياً." }) : null,
    coupon: rewardRow
      ? null
      : deal.coupon
      ? { code: deal.coupon.code, label: couponLabel(rule!), ok: true, hint: deal.hint }
      : normalizeCode(event.arguments.couponCode) || deal.couponError
        ? { code: normalizeCode(event.arguments.couponCode), ok: false, error: deal.couponError, hint: deal.hint }
        : null,
    campaign: deal.campaign ? { slug: deal.campaign.slug } : null,
  });
}

async function campaignVisit(event: { arguments: { ref: string } }) {
  const c = await campaignBySlug(String(event.arguments.ref ?? ""));
  if (!c) return JSON.stringify({ ok: false });
  await dynamo
    .send(
      new UpdateItemCommand({
        TableName: process.env.COUNTERS_TABLE,
        Key: { id: { S: `visit#${c.slug}` } },
        UpdateExpression: "ADD #n :one",
        ExpressionAttributeNames: { "#n": "value" },
        ExpressionAttributeValues: { ":one": { N: "1" } },
      }),
    )
    .catch((err) => console.error("counting the visit failed", err));
  const coupon = await getCoupon(normalizeCode(c.couponCode));
  const usable = coupon && !couponProblem(coupon, { now: new Date(), jars: 99 }) ? coupon : null;
  return JSON.stringify({
    ok: true,
    slug: c.slug,
    endsAt: c.endsAt ?? null,
    coupon: usable ? { code: usable.code, label: couponLabel(ruleOf(usable)) } : null,
  });
}

async function campaignStats(event: { arguments: { slugs: (string | null)[] } }) {
  const slugs = [...new Set((event.arguments.slugs ?? []).filter((s): s is string => Boolean(s)))].slice(0, 100);
  const visits: Record<string, number> = {};
  for (let i = 0; i < slugs.length; i += 100) {
    const chunk = slugs.slice(i, i + 100);
    const r = await dynamo.send(
      new BatchGetItemCommand({
        RequestItems: { [process.env.COUNTERS_TABLE!]: { Keys: chunk.map((s) => ({ id: { S: `visit#${s}` } })) } },
      }),
    );
    for (const item of r.Responses?.[process.env.COUNTERS_TABLE!] ?? []) {
      visits[String(item.id?.S ?? "").replace(/^visit#/, "")] = Number(item.value?.N ?? 0);
    }
  }
  return JSON.stringify({ visits });
}

// ---- Gift campaigns: the shop's offer, and the team's actions -----------------------

// The live campaign as the shop shows it (banner, flavors), or null when there is none or
// its jars are used up.
async function giftOffer() {
  const offer = await giftNow();
  if (!offer || !offer.rules.products.length || (offer.left != null && offer.left <= 0)) return JSON.stringify(null);
  return JSON.stringify(offerOf(offer.rules));
}

type GiftAdminArgs = { action: string; campaignId?: string | null; orderId?: string | null; gifts?: unknown };

async function giftAdmin(event: { identity: unknown; arguments: GiftAdminArgs }) {
  const identity = event.identity as AppSyncIdentityCognito | null;
  if (!identity || !(identity.groups ?? []).includes("ADMINS")) throw new Error("forbidden");
  const a = event.arguments;
  giftCache = null;

  // How many of the campaign's jars are taken (after giving back those of cancelled orders).
  if (a.action === "status") {
    const { data: c } = await client.models.GiftCampaign.get({ id: String(a.campaignId ?? "") });
    if (!c) throw new Error("not_found");
    const released = await reconcileGifts(dynamo, c.id, loadGiftOrder);
    const used = await giftsUsed(dynamo, c.id);
    const cap = rulesOf(c).cap;
    return JSON.stringify({ used, cap, left: cap == null ? null : Math.max(0, cap - used), released });
  }

  const { data: order } = await client.models.Order.get({ id: String(a.orderId ?? "") });
  if (!order) throw new Error("not_found");
  const alive = order.status !== "CANCELLED";
  const capOf = async (campaignId: string) => {
    const { data: c } = await client.models.GiftCampaign.get({ id: campaignId });
    return c ? rulesOf(c).cap : null;
  };
  const take = async (campaignId: string, units: number, cap: number | null) => {
    let ok = await setGiftUnits(dynamo, campaignId, order.id, units, cap);
    if (!ok && (await reconcileGifts(dynamo, campaignId, loadGiftOrder))) ok = await setGiftUnits(dynamo, campaignId, order.id, units, cap);
    return ok;
  };
  const plain = (i: { slug: string; nameAr: string; nameEn: string; qty: number; price: number; gift?: boolean | null; campaignId?: string | null }) => ({
    slug: i.slug,
    nameAr: i.nameAr,
    nameEn: i.nameEn,
    qty: i.qty,
    price: i.price,
    gift: i.gift ?? null,
    campaignId: i.campaignId ?? null,
  });

  // After the order's status changed: a cancelled order gives its jars back; a reopened one
  // takes them again. If none are left, the gift stays on the order as a manual gift.
  if (a.action === "sync") {
    const campaignId = order.giftCampaignId;
    const units = Number(order.giftUnits ?? 0);
    if (!countsAgainstCap(campaignId) || !units) return JSON.stringify({ ok: true });
    if (await take(campaignId, alive ? units : 0, await capOf(campaignId))) return JSON.stringify({ ok: true, released: !alive });
    await client.models.Order.update({
      id: order.id,
      giftCampaignId: MANUAL_GIFT,
      items: [...paidLines(order.items).map(plain), ...giftLines(order.items).map((i) => ({ ...plain(i), campaignId: MANUAL_GIFT }))],
    });
    return JSON.stringify({ ok: true, converted: true });
  }

  // The team sets the order's gift lines: [] removes them; campaignId = a campaign or "manual".
  if (a.action === "setGifts") {
    const me = await customerPhone(identity);
    const picks = cleanGiftPicks(a.gifts);
    const units = picks.reduce((n, g) => n + g.qty, 0);
    const target = units ? String(a.campaignId ?? "").trim() || MANUAL_GIFT : null;
    const before = order.giftCampaignId ?? null;
    if (countsAgainstCap(target)) {
      const { data: c } = await client.models.GiftCampaign.get({ id: target });
      if (!c) throw new Error("gift:changed");
      // A campaign that is over can keep the gift it already gave, but gives no new ones.
      if (before !== target && !giftCampaignLive(c)) throw new Error("gift:ended");
      const rules = rulesOf(c);
      const problem = giftProblem(rules, { picks, paidJars: order.jars, phoneUses: giftUses(await historyFor(order.phone), rules.id, order.id) });
      if (problem) throw new Error(`gift:${problem}`);
      if (alive && !(await take(target, units, rules.cap))) throw new Error("gift:cap");
    }
    if (countsAgainstCap(before) && before !== target) await setGiftUnits(dynamo, before, order.id, 0, null);
    const { errors } = await client.models.Order.update({
      id: order.id,
      items: [...paidLines(order.items).map(plain), ...(target ? giftItems(picks, target) : [])],
      giftUnits: units || null,
      giftCampaignId: target,
      editedBy: me,
      editedAt: new Date().toISOString(),
    });
    if (errors?.length) {
      console.error("saving the gift lines failed", JSON.stringify(errors));
      throw new Error("save_failed");
    }
    return JSON.stringify({ ok: true, giftUnits: units });
  }
  throw new Error("unknown_action");
}

// ---- Entry ----------------------------------------------------------------------

export const handler = async (event: unknown) => {
  await warmCatalog();
  if ((event as UrlEvent)?.requestContext?.http) return qiNotification(event as UrlEvent);
  // AppSync sends the operation name at the top level ({ typeName, fieldName, arguments,
  // identity, request }); `info.fieldName` is the other common shape, kept for direct calls.
  const ev = event as { fieldName?: string; info?: { fieldName?: string } } | null;
  const field = ev?.fieldName ?? ev?.info?.fieldName;
  if (field === "appSubscribe") return appSubscribe(event as Parameters<typeof appSubscribe>[0]);
  if (field === "appGift") return appGift(event as Parameters<typeof appGift>[0]);
  if (field === "qiCheck") return qiCheck(event as Parameters<typeof qiCheck>[0]);
  if (field === "qiConfirm") return qiConfirm(event as Parameters<typeof qiConfirm>[0]);
  if (field === "quote") return quote(event as Parameters<typeof quote>[0]);
  if (field === "myPoints") return myPoints(event as Parameters<typeof myPoints>[0]);
  if (field === "pushTest") return pushTest(event as Parameters<typeof pushTest>[0]);
  if (field === "campaignVisit") return campaignVisit(event as Parameters<typeof campaignVisit>[0]);
  if (field === "campaignStats") return campaignStats(event as Parameters<typeof campaignStats>[0]);
  if (field === "giftOffer") return giftOffer();
  // Direct call from the Instagram DM function only (not an AppSync field): the product settings.
  if (field === "productSettings") return (await client.models.ProductSetting.list({ limit: 500 })).data ?? [];
  if (field === "giftAdmin") return giftAdmin(event as Parameters<typeof giftAdmin>[0]);
  try {
    return await placeOrderHandler(event as PlaceOrderEvent);
  } catch (err) {
    // Rejected requests: who sent them (browser name and network only, no personal data).
    const msg = err instanceof Error ? err.message : "";
    if (msg.startsWith("invalid_fields") || msg === "not_signed_in") {
      const headers = (event as { request?: { headers?: Record<string, string> } })?.request?.headers;
      let fields = "";
      if (msg.startsWith("invalid_fields:")) {
        try {
          fields = Object.keys(JSON.parse(msg.slice("invalid_fields:".length))).join(",");
        } catch {}
      }
      console.warn(
        "place-order rejected",
        JSON.stringify({
          code: msg.split(":")[0],
          fields,
          ip: ipPrefix(clientIp(headers)),
          ua: String(headers?.["user-agent"] ?? "").slice(0, 200),
          origin: String(headers?.origin ?? headers?.referer ?? "").slice(0, 120),
          signedIn: Boolean((event as { identity?: unknown })?.identity),
        }),
      );
    }
    throw err;
  }
};
