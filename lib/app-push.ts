// The customer's ÉLUE app on the phone: where it runs, and its notifications (web push; in the
// App Store app, the phone's own notifications: lib/native-push.ts).
// Used by the install page (/app), the first-open sheet (AppWelcome) and «حسابي» (AppNotifications).
import { dataClient } from "./data";
import { isNativeApp, isNativeUa, nativeEndpoint, nativePermission, nativeRequestPermission, nativeToken, nativeTurnedOff, setNativeTurnedOff } from "./native-push";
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

// Opened from the Home Screen icon (installed) or the App Store app, not in a browser tab.
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    isNativeApp() ||
    isNativeUa());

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
  typeof window !== "undefined" && (isNativeApp() || ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window));

// Whether this phone allows ÉLUE's notifications: granted, denied, or not asked yet (default).
export async function pushPermission(): Promise<NotificationPermission> {
  if (isNativeApp()) return nativePermission();
  if (typeof Notification === "undefined") return "denied";
  return Notification.permission;
}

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
async function saveEndpoint(endpoint: string, p256dh: string, authKey: string, signedIn: boolean): Promise<{ giftSent: boolean }> {
  const { data, errors } = await dataClient.mutations.appSubscribe(
    {
      endpoint,
      p256dh,
      authKey,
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

export async function saveSubscription(sub: PushSubscription, signedIn: boolean): Promise<{ giftSent: boolean }> {
  const json = sub.toJSON();
  return saveEndpoint(sub.endpoint, json.keys?.p256dh ?? "", json.keys?.auth ?? "", signedIn);
}

// The App Store app: its APNs token, saved as "apns:<token>" (no web push keys).
const NATIVE_SAVED = "elue.apns.saved";
async function saveNative(token: string, signedIn: boolean): Promise<{ giftSent: boolean }> {
  const r = await saveEndpoint(nativeEndpoint(token), "apns", "apns", signedIn);
  try {
    localStorage.setItem(NATIVE_SAVED, `${token}|${signedIn ? "in" : "out"}`);
  } catch {}
  return r;
}

// This phone's notification address, whether it's a browser/Home Screen app or the App Store app.
export async function currentEndpoint(): Promise<string | null> {
  if (isNativeApp()) {
    if (nativeTurnedOff()) return null;
    const token = await nativeToken();
    return token ? nativeEndpoint(token) : null;
  }
  return (await currentSubscription())?.endpoint ?? null;
}

// Signed in on a phone whose notifications are on: save the phone with their account.
export async function linkThisPhone(): Promise<boolean> {
  if (isNativeApp()) {
    if (nativeTurnedOff()) return false;
    const token = await nativeToken();
    if (!token) return false;
    await saveNative(token, true);
    return true;
  }
  const sub = await currentSubscription();
  if (!sub) return false;
  await saveSubscription(sub, true);
  return true;
}

// Asks for permission (must run straight from a tap: iPhone), subscribes and saves the phone.
export async function turnOnPush(signedIn: boolean): Promise<{ permission: NotificationPermission; giftSent: boolean }> {
  if (isNativeApp()) {
    const permission = await nativeRequestPermission();
    if (permission !== "granted") return { permission, giftSent: false };
    setNativeTurnedOff(false);
    const token = await nativeToken();
    if (!token) throw new Error("no_token");
    const { giftSent } = await saveNative(token, signedIn);
    track("push_on", { data: "ios_app" });
    return { permission, giftSent };
  }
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
// The App Store app sends "ios-app:<visitor id>" instead, notifications on or off: Apple doesn't
// allow a reward for turning notifications on, so there the gift is for ordering from the app.
export async function appDeviceNow(): Promise<string | null> {
  if (isNativeApp() || isNativeUa()) return `ios-app:${visitorId()}`;
  if (!isStandalone()) return null;
  try {
    return await currentEndpoint();
  } catch {
    return null;
  }
}

// Installed app, notifications allowed, but the phone lost its subscription (e.g. reinstalled):
// subscribe again quietly (no question: permission is already given) and save it.
export async function resubscribeIfNeeded(signedIn: boolean): Promise<void> {
  if (isNativeApp()) {
    // Apple can change the token (restore, reinstall): save it again when it differs.
    if (nativeTurnedOff()) return;
    const token = await nativeToken();
    if (!token) return;
    let saved = "";
    try {
      saved = localStorage.getItem(NATIVE_SAVED) ?? "";
    } catch {}
    if (saved !== `${token}|${signedIn ? "in" : "out"}`) await saveNative(token, signedIn);
    return;
  }
  if (!isStandalone() || !pushSupported() || Notification.permission !== "granted") return;
  const reg = await swRegistration();
  if (!reg || (await reg.pushManager.getSubscription())) return;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes() as BufferSource });
  await saveSubscription(sub, signedIn);
}
