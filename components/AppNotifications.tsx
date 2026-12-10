"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { dataClient } from "@/lib/data";
import { vapidKeyBytes } from "@/lib/push";
import { site } from "@/lib/site";
import Link from "next/link";
import { appGiftOn, isIos, isStandalone, linkThisPhone, saveSubscription, swRegistration as registration, turnOnPush } from "@/lib/app-push";
import { isNativeApp, nativeEndpoint, nativePermission, nativeTurnedOff, savedNativeToken, setNativeTurnedOff } from "@/lib/native-push";

// «حسابي»: notifications on this phone (web push) for the customer's own orders. The app gift
// (site.appGift) is handled by the first-open sheet (AppWelcome) and applied at checkout.
// iPhone: only from the Home Screen (Apple's rule), so it points to the install steps.
type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
type InstallPrompt = Event & { prompt: () => Promise<void> };
async function save(sub: PushSubscription): Promise<void> {
  await saveSubscription(sub, true);
}

async function forget(endpoint: string) {
  const { data } = await dataClient.models.CustomerPush.listCustomerPushByEndpoint({ endpoint }, { authMode: "userPool" });
  await Promise.all((data ?? []).map((s) => dataClient.models.CustomerPush.delete({ id: s.id }, { authMode: "userPool" })));
}

export function AppNotifications() {
  const auth = useAuth();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  useEffect(() => {
    if (auth.status !== "signedIn") return;
    (async () => {
      if (isNativeApp()) {
        // The App Store app: the phone's own notifications (lib/native-push.ts).
        const p = await nativePermission();
        if (p === "denied") return setState("denied");
        if (p === "granted" && !nativeTurnedOff() && (await linkThisPhone().catch(() => false))) return setState("on");
        return setState("off");
      }
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await registration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        setState("on");
        await save(sub).catch(() => null);
      } else setState("off");
    })().catch(() => setState("unsupported"));
  }, [auth.status]);

  if (auth.status !== "signedIn" || auth.isAdmin) return null;
  if (state === "loading" || state === "unsupported") return null;

  async function turnOn() {
    setBusy(true);
    setNote("");
    try {
      if (isNativeApp()) {
        const r = await turnOnPush(true);
        setState(r.permission === "granted" ? "on" : r.permission === "denied" ? "denied" : "off");
        return;
      }
      const permission = await Notification.requestPermission(); // straight from the tap (iPhone)
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await registration();
      if (!reg) throw new Error("no_sw");
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes() as BufferSource }));
      await save(sub);
      setState("on");
    } catch {
      setNote("ما گدرنا نفعّل الإشعارات. جرّبوا مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      if (isNativeApp()) {
        const token = savedNativeToken();
        setNativeTurnedOff(true);
        if (token) await forget(nativeEndpoint(token));
        setState("off");
        return;
      }
      const reg = await registration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await forget(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setNote("ما گدرنا نطفّيها. جرّبوا مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  const offer = "فعّلوها حتى نخبركم بطلباتكم.";
  const appInvite = appGiftOn() && !isStandalone();

  return (
    <section className="app-notify" aria-label="الإشعارات">
      <h2>إشعارات ÉLUE</h2>
      {state === "on" ? (
        <>
          <p>شغّالة على هذا الجهاز.</p>
          <button type="button" className="btn btn--small btn--quiet" disabled={busy} onClick={() => void turnOff()}>
            إيقاف
          </button>
        </>
      ) : state === "off" ? (
        <>
          <p>{offer}</p>
          <div className="app-notify__actions">
            <button type="button" className="btn btn--small" disabled={busy} onClick={() => void turnOn()}>
              تفعيل الإشعارات
            </button>
            {installPrompt && (
              <button type="button" className="btn btn--small btn--quiet" onClick={() => void installPrompt.prompt()}>
                تثبيت التطبيق
              </button>
            )}
          </div>
        </>
      ) : state === "ios-install" ? (
        <p>
          على الآيفون تشتغل من تطبيق ÉLUE. <Link href="/app">نزّلوا التطبيق</Link>
        </p>
      ) : (
        <p>مطفّية. فعّلوها من إعدادات الموبايل.</p>
      )}
      {appInvite && state !== "ios-install" && (
        <p>
          <Link href="/app">{site.appGift.title} من تطبيق ÉLUE</Link>
        </p>
      )}
      {note && <p className="app-notify__note">{note}</p>}
    </section>
  );
}
