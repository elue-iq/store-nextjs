"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { dataClient } from "@/lib/data";
import { vapidKeyBytes } from "@/lib/push";
import { site } from "@/lib/site";
import Link from "next/link";
import { appGiftOn, isIos, isStandalone, saveSubscription, swRegistration as registration } from "@/lib/app-push";

// «حسابي»: notifications on this phone (web push) for the customer's own orders, with a
// thank-you: a one-use code (site.appGift). Android and computers: right in the browser.
// iPhone: only from the Home Screen (Apple's rule), so it shows the two steps first.
type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
type InstallPrompt = Event & { prompt: () => Promise<void> };
type Gift = { code: string; title: string };

// The gift (code) belongs to the installed app only: the website shows the way to the app.
const giftOn = () => appGiftOn() && isStandalone();

async function save(sub: PushSubscription): Promise<Gift | null> {
  return (await saveSubscription(sub, true)).gift;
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
  const [gift, setGift] = useState<Gift | null>(null);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [copied, setCopied] = useState(false);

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
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await registration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        setState("on");
        const g = await save(sub).catch(() => null);
        if (giftOn()) setGift(g);
      } else setState("off");
    })().catch(() => setState("unsupported"));
  }, [auth.status]);

  if (auth.status !== "signedIn" || auth.isAdmin) return null;
  if (state === "loading" || state === "unsupported") return null;

  async function turnOn() {
    setBusy(true);
    setNote("");
    try {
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
      const g = await save(sub);
      setState("on");
      if (giftOn()) setGift(g);
    } catch {
      setNote("ما گدرنا نفعّل الإشعارات. جرّبوا مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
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

  const offer = giftOn() ? `فعّلوها وخذوا ${site.appGift.title} على طلبكم الجاي.` : "فعّلوها حتى نخبركم بحالة طلبكم.";
  const appInvite = appGiftOn() && !isStandalone();

  return (
    <section className="app-notify" aria-label="الإشعارات">
      <h2>إشعارات ÉLUE</h2>
      {state === "on" ? (
        <>
          <p>الإشعارات شغّالة على هذا الجهاز: نخبركم بطلباتكم وعروضنا.</p>
          {gift && (
            <div className="app-notify__gift">
              <span>
                هديتكم: {gift.title}
                <small> (مرة وحدة، اكتبوا الكود عند الطلب)</small>
              </span>
              <button
                type="button"
                className="app-notify__code"
                dir="ltr"
                onClick={() => {
                  void navigator.clipboard?.writeText(gift.code).then(() => setCopied(true));
                }}
              >
                {gift.code}
                <small>{copied ? "تم النسخ" : "انسخ"}</small>
              </button>
            </div>
          )}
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
          على الآيفون الإشعارات تشتغل من تطبيق ÉLUE على الشاشة الرئيسية.{" "}
          <Link href="/app">شلون أنزّل التطبيق؟</Link>
          {appGiftOn() && ` وبعدها فعّلوا الإشعارات وخذوا ${site.appGift.title} على طلبكم الجاي من التطبيق.`}
        </p>
      ) : (
        <p>الإشعارات مطفّية لهذا الموقع. فعّلوها من إعدادات الجهاز وارجعوا هنا.</p>
      )}
      {appInvite && state !== "ios-install" && (
        <p>
          {site.appGift.title} على طلبكم الجاي لمن تطلبون من تطبيق ÉLUE. <Link href="/app">شلون أنزّل التطبيق؟</Link>
        </p>
      )}
      {note && <p className="app-notify__note">{note}</p>}
    </section>
  );
}
