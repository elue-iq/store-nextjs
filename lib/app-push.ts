// The customer's ÉLUE app on the phone: where it runs, and its notifications (web push).
// Used by the install page (/app), the first-open sheet (AppWelcome) and «حسابي» (AppNotifications).
import { dataClient } from "./data";
import { parseJsonResult } from "./json-result";
import { vapidKeyBytes } from "./push";
import { site } from "./site";
import { track, visitorId } from "./track";


const ua = () => (typeof navigator === "undefined" ? "" : navigator.userAgent);

export const isIos = () => /iPhone|iPad|iPod/.test(ua()) || (ua().includes("Macintosh") && navigator.maxTouchPoints > 1);
export const isAndroid = () => /Android/i.test(ua());
// iPhone browsers other than Safari (Chrome, Firefox, Edge): they add to the Home Screen from
// the share button in their address bar (iOS 16.4+), the app then works like Safari's.
export const iosOtherBrowser = (): "Chrome" | "Firefox" | "Edge" | null =>
  /CriOS/.test(ua()) ? "Chrome" : /FxiOS/.test(ua()) ? "Firefox" : /EdgiOS/.test(ua()) ? "Edge" : null;

// Opened from the Home Screen icon (installed), not in a browser tab.
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

// Inside another app's own browser (Instagram, Facebook, TikTok, Snapchat…): it cannot install
// the app, so the page first sends the visitor to Safari or Chrome.
export function inAppBrowser(): "instagram" | "facebook" | "tiktok" | "snapchat" | "other" | null {
  const u = ua();
  if (/Instagram/i.test(u)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(u)) return "facebook";
  if (/musical_ly|BytedanceWebview|TikTok/i.test(u)) return "tiktok";
  if (/Snapchat/i.test(u)) return "snapchat";
  if (isAndroid() && /; wv\)/.test(u)) return "other";
  return null;
}

// Android: opens the install page in Chrome, out of Instagram/Facebook's own browser.
export const chromeIntent = (host: string) => `intent://${host}/app#Intent;scheme=https;package=com.android.chrome;end`;

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// The free-delivery thank-you for turning notifications on: always on test copies.
export const appGiftOn = () => site.appGift.enabled || process.env.NEXT_PUBLIC_STAGE !== "amplify";

export function deviceName(): string {
  const u = ua();
  if (/iPhone/.test(u)) return "iPhone";
  if (/iPad/.test(u)) return "iPad";
  if (/Android/.test(u)) return "Android";
  if (/Mac/.test(u)) return "Mac";
  if (/Windows/.test(u)) return "Windows";
  return "جهاز";
}

export async function swRegistration() {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported() || Notification.permission !== "granted") return null;
  const reg = await swRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

// Saves the phone with the server (signed in: linked to the account). In the installed app the
// server sends the gift notification; giftSent = this phone has the gift (free delivery).
export async function saveSubscription(sub: PushSubscription, signedIn: boolean): Promise<{ giftSent: boolean }> {
  const json = sub.toJSON();
  const { data, errors } = await dataClient.mutations.appSubscribe(
    {
      endpoint: sub.endpoint,
      p256dh: json.keys?.p256dh ?? "",
      authKey: json.keys?.auth ?? "",
      device: deviceName(),
      installed: isStandalone(),
      visitor: visitorId(), // the installed app's own id: its gift clock (AppStart)
    },
    { authMode: signedIn ? "userPool" : "apiKey" },
  );
  if (errors?.length) throw new Error(errors[0].message);
  const r = parseJsonResult<{ ok?: boolean; giftSent?: boolean }>(data);
  return { giftSent: Boolean(r?.giftSent) };
}

// Asks for permission (must run straight from a tap: iPhone), subscribes and saves the phone.
export async function turnOnPush(signedIn: boolean): Promise<{ permission: NotificationPermission; giftSent: boolean }> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { permission, giftSent: false };
  const reg = await swRegistration();
  if (!reg) throw new Error("no_sw");
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes() as BufferSource }));
  const { giftSent } = await saveSubscription(sub, signedIn);
  track("push_on", { data: isStandalone() ? "app" : "browser" });
  return { permission, giftSent };
}

// The installed app with its notifications on: this phone's notification address, sent with the
// quote and the order (the app gift needs it). A browser tab, or notifications off: null.
export async function appDeviceNow(): Promise<string | null> {
  if (!isStandalone()) return null;
  try {
    return (await currentSubscription())?.endpoint ?? null;
  } catch {
    return null;
  }
}

// Installed app, notifications allowed, but the phone lost its subscription (e.g. reinstalled):
// subscribe again quietly (no question: permission is already given) and save it.
export async function resubscribeIfNeeded(signedIn: boolean): Promise<void> {
  if (!isStandalone() || !pushSupported() || Notification.permission !== "granted") return;
  const reg = await swRegistration();
  if (!reg || (await reg.pushManager.getSubscription())) return;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes() as BufferSource });
  await saveSubscription(sub, signedIn);
}
