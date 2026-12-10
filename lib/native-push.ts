// The ÉLUE iPhone app from the App Store (mobile/: a native shell that opens elue-iq.com).
// Inside it, web notifications don't exist (Apple allows them only in Safari and Home Screen
// web apps), so the app's own notifications are used: the push plugin of the shell, reached through
// window.Capacitor. The phone's APNs token is saved like a web push address, as "apns:<token>",
// and the server sends to it through Apple (place-order/apns.ts).

type Perm = "granted" | "denied" | "default";
type Listener = { remove: () => Promise<void> };
type PushPlugin = {
  checkPermissions: () => Promise<{ receive: string }>;
  requestPermissions: () => Promise<{ receive: string }>;
  register: () => Promise<void>;
  // The shell's bridge answers with the handle itself (not a promise); Promise.resolve covers both.
  addListener: (event: string, fn: (payload: unknown) => void) => Listener | Promise<Listener>;
};
type Capacitor = { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: Record<string, unknown> };

const cap = (): Capacitor | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { Capacitor?: Capacitor }).Capacitor;

// The App Store / Google Play app (not a browser tab, not the Home Screen web app).
export const isNativeApp = () => cap()?.isNativePlatform?.() === true;
// Also from the user agent the shell adds (mobile/capacitor.config.json appendUserAgent), for
// code that runs before the bridge is ready.
export const isNativeUa = () => typeof navigator !== "undefined" && /ELUEApp\//.test(navigator.userAgent);

const plugin = (): PushPlugin | null => (isNativeApp() ? ((cap()?.Plugins?.PushNotifications as PushPlugin | undefined) ?? null) : null);

const TOKEN_KEY = "elue.apns";
export const nativeEndpoint = (token: string) => `apns:${token}`;

function toPerm(receive: string): Perm {
  if (receive === "granted") return "granted";
  if (receive === "denied") return "denied";
  return "default"; // prompt, prompt-with-rationale
}

export async function nativePermission(): Promise<Perm> {
  const p = plugin();
  if (!p) return "denied";
  return toPerm((await p.checkPermissions()).receive);
}

export async function nativeRequestPermission(): Promise<Perm> {
  const p = plugin();
  if (!p) return "denied";
  return toPerm((await p.requestPermissions()).receive);
}

// The phone's token: registers with Apple (no question once permission is given) and waits for
// the answer. Kept so the next open doesn't wait.
export async function nativeToken(timeoutMs = 10_000): Promise<string | null> {
  const p = plugin();
  if (!p || (await nativePermission()) !== "granted") return null;
  const token = await new Promise<string | null>((resolve) => {
    let done = false;
    const handles: Listener[] = [];
    const finish = (v: string | null) => {
      if (done) return;
      done = true;
      // Removed a moment later, so a handle that arrives after the answer is removed too.
      setTimeout(() => handles.forEach((h) => void h.remove()), 0);
      resolve(v);
    };
    void Promise.resolve(p.addListener("registration", (t) => finish(String((t as { value?: string })?.value ?? "") || null))).then((h) => handles.push(h));
    void Promise.resolve(p.addListener("registrationError", () => finish(null))).then((h) => handles.push(h));
    setTimeout(() => finish(null), timeoutMs);
    void p.register().catch(() => finish(null));
  });
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else return localStorage.getItem(TOKEN_KEY);
  } catch {}
  return token;
}

export function savedNativeToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

// A tap on a notification opens its page (the server puts it in `url`).
let tapsWired = false;
export function openNotificationTaps() {
  const p = plugin();
  if (!p || tapsWired) return;
  tapsWired = true;
  void p.addListener("pushNotificationActionPerformed", (a) => {
    const data = (a as { notification?: { data?: Record<string, unknown> } })?.notification?.data ?? {};
    const url = String(data.url ?? "");
    if (url.startsWith("/") || url.startsWith("https://elue-iq.com")) window.location.href = url;
  });
}

// «إيقاف» in حسابي: the phone keeps Apple's permission, so the app remembers it was turned off and
// doesn't save the phone again until «تفعيل الإشعارات».
const OFF_KEY = "elue.apns.off";
export function nativeTurnedOff(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}
export function setNativeTurnedOff(off: boolean) {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {}
}
