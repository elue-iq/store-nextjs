"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { dataClient } from "@/lib/data";
import { parseJsonResult } from "@/lib/json-result";
import { vapidKeyBytes } from "@/lib/push";
import { site } from "@/lib/site";

// «حسابي»: notifications on this phone (web push) for the customer's own orders, with a
// thank-you: a one-use code (site.appGift). Android and computers: right in the browser.
// iPhone: only from the Home Screen (Apple's rule), so it shows the two steps first.
type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
type InstallPrompt = Event & { prompt: () => Promise<void> };
type Gift = { code: string; title: string };

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const giftOn = () => site.appGift.enabled || process.env.NEXT_PUBLIC_STAGE !== "amplify";

function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Mac/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "جهاز";
}

async function registration() {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
}

async function save(sub: PushSubscription) {
  const { data } = await dataClient.models.CustomerPush.listCustomerPushByEndpoint({ endpoint: sub.endpoint }, { authMode: "userPool" });
  if (data?.length) return;
  const json = sub.toJSON();
  const { errors } = await dataClient.models.CustomerPush.create(
    { endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", authKey: json.keys?.auth ?? "", device: deviceName() },
    { authMode: "userPool" },
  );
  if (errors?.length) throw new Error(errors[0].message);
}

async function forget(endpoint: string) {
  const { data } = await dataClient.models.CustomerPush.listCustomerPushByEndpoint({ endpoint }, { authMode: "userPool" });
  await Promise.all((data ?? []).map((s) => dataClient.models.CustomerPush.delete({ id: s.id }, { authMode: "userPool" })));
}

async function loadGift(): Promise<Gift | null> {
  const { data } = await dataClient.mutations.appGift({ authMode: "userPool" });
  const r = parseJsonResult<{ code: string | null; title?: string }>(data);
  return r?.code ? { code: r.code, title: r.title ?? "" } : null;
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
        await save(sub).catch(() => {});
        if (giftOn()) setGift(await loadGift().catch(() => null));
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
      await save(sub);
      setState("on");
      if (giftOn()) setGift(await loadGift().catch(() => null));
    } catch {
      setNote("ما گدرنا نفعّل الإشعارات. جرّب مرة ثانية.");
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
      setNote("ما گدرنا نطفّيها. جرّب مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  const offer = giftOn() ? `فعّلها واحصل على ${site.appGift.title} لطلبك القادم.` : "فعّلها حتى نخبرك بحالة طلبك.";

  return (
    <section className="app-notify" aria-label="الإشعارات">
      <h2>إشعارات ÉLUE</h2>
      {state === "on" ? (
        <>
          <p>الإشعارات شغّالة على هذا الجهاز: نخبرك باستلام طلبك.</p>
          {gift && (
            <div className="app-notify__gift">
              <span>
                هديتك: {gift.title}
                <small> (مرة واحدة، اكتب الكود عند الطلب)</small>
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
          على الآيفون: افتح الموقع بسفاري، اضغط مشاركة ثم «إضافة إلى الشاشة الرئيسية»، وافتح ÉLUE من الشاشة الرئيسية، وبعدها فعّل الإشعارات من هنا.
          {giftOn() && ` وتحصل على ${site.appGift.title} لطلبك القادم.`}
        </p>
      ) : (
        <p>الإشعارات مرفوضة لهذا الموقع. فعّلها من إعدادات الجهاز وارجع هنا.</p>
      )}
      {note && <p className="app-notify__note">{note}</p>}
    </section>
  );
}
