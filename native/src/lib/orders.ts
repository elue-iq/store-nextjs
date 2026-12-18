// The backend calls the screens use: price a cart, place an order, the customer's orders,
// saved delivery details, delete the account. Same API and rules as the website.

import { Platform } from "react-native";
import { gql, parseJson } from "./api";
import { site } from "@shared/site";
import { visitorId } from "./visitor";
import { savedEndpoint } from "./push";

export type Quote = {
  subtotal: number;
  discount: number;
  creditUsed: number;
  total: number;
  freeDelivery: boolean;
  deliveryFee: number;
  pay: number;
  jars: number;
  coupon: { code: string; ok: boolean; label?: string; error?: string | null } | null;
};

// Which installed app this is, for the app gift (place-order appGiftProblem):
// - iPhone: "ios-app:<visitor id>": the gift is for ordering from the app, notifications on or
//   off (Apple 3.2.2 doesn't allow a reward for turning them on);
// - Android: with notifications on, this phone's notification address ("fcm:<token>"), the
//   gift's proof; without, "android-app:<visitor id>" (no gift until they're on).
export async function appDevice(): Promise<string | undefined> {
  if (Platform.OS === "ios") return `ios-app:${await visitorId()}`;
  if (Platform.OS === "android") return (await savedEndpoint()) ?? `android-app:${await visitorId()}`;
  return undefined;
}

// Android: the gift waits for notifications (shown as «فعّلوا الإشعارات…» instead of the clock).
export const giftNeedsPush = Platform.OS === "android";

// The app gift (site.appGift): free delivery on the first order, for 48 hours from the first open.
// The server keeps the clock and decides (appGiftStatus, place-order appGiftProblem); the app only
// shows the time left and sends the gift's code with the price check and the order.
export type AppGift = { on: boolean; endsAt?: string; used?: boolean; expired?: boolean };
let gift: AppGift | null = null;
let giftOk = false; // the last price check accepted the gift's code
const giftListeners = new Set<() => void>();
export const onAppGift = (fn: () => void) => {
  giftListeners.add(fn);
  return () => void giftListeners.delete(fn);
};
export const currentAppGift = () => gift;
export function appGiftRunning(g: AppGift | null = gift): g is AppGift & { endsAt: string } {
  return !!g && g.on && !g.used && !g.expired && !!g.endsAt && Date.parse(g.endsAt) > Date.now();
}

export async function getQuote(items: { slug: string; qty: number }[], signedIn: boolean, couponCode?: string): Promise<Quote | null> {
  const ask = async (code?: string) => {
    const d = await gql<{ quote: string }>(
      `query($items:AWSJSON!,$couponCode:String,$appDevice:String){quote(items:$items,couponCode:$couponCode,appDevice:$appDevice)}`,
      { items: JSON.stringify(items), couponCode: code || undefined, appDevice: await appDevice() },
      signedIn ? "user" : "key",
    );
    const q = parseJson<Quote>(d.quote);
    return q && typeof q.total === "number" ? q : null;
  };
  // Android without notifications: no gift yet (the server would refuse it).
  const waiting = giftNeedsPush && !(await savedEndpoint());
  if (couponCode || !appGiftRunning() || waiting) {
    giftOk = false;
    return ask(couponCode);
  }
  // The gift's code goes with the check; if the server refuses it (used, expired, not this
  // phone's), price the cart without it so the order is never blocked by the gift.
  const withGift = await ask(site.appGift.code);
  giftOk = !!withGift?.coupon?.ok;
  return giftOk ? withGift : ask();
}

// Starts the app gift's clock on the first open (kept by the server) and keeps what it says.
export async function appGiftStatus(): Promise<void> {
  try {
    const d = await gql<{ appGiftStatus: string }>(`mutation($visitor:String!){appGiftStatus(visitor:$visitor)}`, { visitor: await visitorId() });
    gift = parseJson<AppGift>(d.appGiftStatus);
    giftListeners.forEach((f) => f());
  } catch {}
}

export type PlaceInput = {
  name: string;
  province: string;
  area: string;
  address: string;
  note?: string;
  phone2?: string;
  items: { slug: string; qty: number }[];
  slotAccepted?: boolean;
  deliverySlot?: string;
  deliveryDate?: string;
  couponCode?: string;
  marketingConsent?: boolean;
};

export async function placeOrder(o: PlaceInput): Promise<{ orderNumber: string; createdAt: string }> {
  const d = await gql<{ placeOrder: { orderNumber: string; createdAt: string } }>(
    `mutation($name:String!,$province:String!,$area:String!,$address:String!,$note:String,$phone2:String,$source:String,$items:AWSJSON!,$slotAccepted:Boolean,$deliverySlot:String,$deliveryDate:String,$couponCode:String,$marketingConsent:Boolean,$appDevice:String,$tracking:String){
      placeOrder(name:$name,province:$province,area:$area,address:$address,note:$note,phone2:$phone2,source:$source,items:$items,slotAccepted:$slotAccepted,deliverySlot:$deliverySlot,deliveryDate:$deliveryDate,couponCode:$couponCode,marketingConsent:$marketingConsent,appDevice:$appDevice,tracking:$tracking){orderNumber createdAt}}`,
    {
      ...o,
      couponCode: o.couponCode || (giftOk && appGiftRunning() ? site.appGift.code : undefined),
      items: JSON.stringify(o.items),
      source: Platform.OS === "ios" ? "ios_app" : "android_app",
      appDevice: await appDevice(),
      // "ELUEApp/": the server never reports app orders to Meta (no tracking: the app's privacy
      // label says ÉLUE doesn't track, so Apple's tracking prompt is not needed).
      tracking: JSON.stringify({ ua: `ELUEApp/1 (${Platform.OS}; native)` }),
    },
    "user",
  );
  return d.placeOrder;
}

export type OrderItem = { slug: string; nameAr: string; nameEn: string; qty: number; price: number; gift?: boolean | null };
export type Order = {
  id: string;
  orderNumber: string;
  name: string;
  province?: string | null;
  area?: string | null;
  address: string;
  note?: string | null;
  items: OrderItem[];
  total: number;
  status: "NEW" | "CONFIRMED" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  freeDelivery?: boolean | null;
  paid?: boolean | null;
  deliveryPaid?: boolean | null;
  discount?: number | null;
  deliverySlot?: string | null;
  deliveryDate?: string | null;
  createdAt: string;
};

export const STATUS_AR: Record<Order["status"], string> = {
  NEW: "استلمنا طلبكم",
  CONFIRMED: "تأكّد طلبكم",
  OUT_FOR_DELIVERY: "بالطريق إليكم",
  DELIVERED: "وصل",
  CANCELLED: "انلغى",
};
export const OPEN = ["NEW", "CONFIRMED", "OUT_FOR_DELIVERY"];

const ORDER_FIELDS = "id orderNumber name province area address note items{slug nameAr nameEn qty price gift} total status freeDelivery paid deliveryPaid discount deliverySlot deliveryDate createdAt";

export async function myOrders(owner: string): Promise<Order[]> {
  const all: Order[] = [];
  let nextToken: string | null = null;
  do {
    const d: { listOrderByOwner: { items: Order[]; nextToken: string | null } } = await gql(
      `query($owner:String!,$nextToken:String){listOrderByOwner(owner:$owner,limit:100,nextToken:$nextToken){items{${ORDER_FIELDS}} nextToken}}`,
      { owner, nextToken },
      "user",
    );
    all.push(...d.listOrderByOwner.items.filter(Boolean));
    nextToken = d.listOrderByOwner.nextToken;
  } while (nextToken);
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export type Profile = { id: string; name: string; province: string; area: string; address: string; updatedAt?: string };

export async function loadProfile(): Promise<Profile | null> {
  const d = await gql<{ listCustomerProfiles: { items: Profile[] } }>(
    `query{listCustomerProfiles(limit:10){items{id name province area address updatedAt}}}`,
    {},
    "user",
  );
  const p = [...d.listCustomerProfiles.items].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
  return p ?? null;
}

export async function saveProfile(v: Omit<Profile, "id">, id?: string | null): Promise<Profile> {
  const input = { name: v.name, province: v.province, area: v.area, address: v.address };
  if (id) {
    const d = await gql<{ updateCustomerProfile: Profile }>(
      `mutation($input:UpdateCustomerProfileInput!){updateCustomerProfile(input:$input){id name province area address}}`,
      { input: { id, ...input } },
      "user",
    );
    return d.updateCustomerProfile;
  }
  const d = await gql<{ createCustomerProfile: Profile }>(
    `mutation($input:CreateCustomerProfileInput!){createCustomerProfile(input:$input){id name province area address}}`,
    { input },
    "user",
  );
  return d.createCustomerProfile;
}

// Required by the App Store (5.1.1(v)): the customer deletes their own account in the app.
// The server deletes their record, activity, saved address, notification phones and the login.
export async function deleteMyAccount(): Promise<void> {
  const d = await gql<{ deleteMyAccount: string }>(`mutation{deleteMyAccount}`, {}, "user");
  const r = parseJson<{ ok?: boolean }>(d.deleteMyAccount);
  if (r && r.ok === false) throw new Error("delete_failed");
}
