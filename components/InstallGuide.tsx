"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { appGiftOn, inAppBrowser, iosOtherBrowser, isAndroid, isIos, isStandalone } from "@/lib/app-push";
import { site } from "@/lib/site";

// The install page (/app). Works out where the visitor is and shows only their steps:
// inside Instagram/Facebook/TikTok (open in Safari/Chrome first), iPhone Safari (Share →
// Add to Home Screen), Android Chrome (the install button), a computer (open on the phone).
type Where = "loading" | "installed" | "inapp-ios" | "inapp-android" | "ios" | "ios-browser" | "android" | "desktop";
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

function IconShare() {
  return (
    <svg className="app-install__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function IconPlus() {
  return (
    <svg className="app-install__icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8v8M8 12h8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function InstallGuide() {
  const [where, setWhere] = useState<Where>("loading");
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState("");
  const [browser, setBrowser] = useState("Chrome");

  useEffect(() => {
    setUrl(`${window.location.origin}/app`);
    setBrowser(iosOtherBrowser() ?? "Chrome");
    const app = inAppBrowser();
    setWhere(
      isStandalone()
        ? "installed"
        : app
          ? isAndroid()
            ? "inapp-android"
            : "inapp-ios"
          : isIos()
            ? iosOtherBrowser()
              ? "ios-browser"
              : "ios"
            : isAndroid()
              ? "android"
              : "desktop",
    );
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  }

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice?.catch(() => null);
    if (choice?.outcome === "accepted") setInstalled(true);
    setPrompt(null);
  }

  const host = url ? new URL(url).host : "elue-iq.com";
  const gift = appGiftOn();

  return (
    <div className="app-install">
      <header className="app-install__head">
        <Image src="/app/v2/icon-512.png" alt="" width={88} height={88} className="app-install__logo" priority />
        <h1>تطبيق ÉLUE على موبايلكم</h1>
        <p>
          {gift
            ? `نزّلوه، فعّلوا الإشعارات، وخذوا ${site.appGift.title} على طلبكم الجاي.`
            : "نزّلوه وفعّلوا الإشعارات، حتى توصلكم طلباتكم وعروضنا أول بأول."}
        </p>
      </header>

      {where === "loading" ? null : where === "installed" || installed ? (
        <section className="app-install__card">
          <h2>التطبيق نازل عندكم</h2>
          <p>{installed ? "افتحوا ÉLUE من الشاشة الرئيسية، وراح يطلعلكم طلب تفعيل الإشعارات." : "فعّلوا الإشعارات من الرسالة اللي تطلع، أو من «حسابي»."}</p>
          <Link href="/" className="btn btn--full">
            للمتجر
          </Link>
        </section>
      ) : where === "inapp-android" ? (
        <section className="app-install__card">
          <h2>أول شي افتحوا الصفحة بـ Chrome</h2>
          <p>من داخل إنستغرام ما ينزل التطبيق.</p>
          <a className="btn btn--full" href={`intent://${host}/app#Intent;scheme=https;package=com.android.chrome;end`}>
            افتحوها بـ Chrome
          </a>
          <ol className="app-install__steps">
            <li>
              إذا ما انفتحت: اضغطوا <b>⋮</b> فوق، واختاروا <b>«فتح في Chrome»</b> أو <b>«فتح في المتصفح»</b>.
            </li>
          </ol>
        </section>
      ) : where === "inapp-ios" ? (
        <section className="app-install__card">
          <h2>أول شي افتحوا الصفحة بالمتصفح</h2>
          <p>من داخل إنستغرام ما ينزل التطبيق. إنستغرام ما يسمح نفتح المتصفح بدالكم، فهاي خطوتين:</p>
          <ol className="app-install__steps">
            <li>
              اضغطوا <b>•••</b> فوق على اليمين.
            </li>
            <li>
              اختاروا <b>«فتح في المتصفح الخارجي»</b> (Open in external browser).
            </li>
          </ol>
          <p className="app-install__after">الصفحة تنفتح بـ Safari أو Chrome، وهناك تطلعلكم خطوات التنزيل.</p>
          <button type="button" className="btn btn--quiet btn--full" onClick={() => void copyLink()}>
            {copied ? "انتسخ الرابط، الصقوه بـ Safari" : "أو انسخوا الرابط والصقوه بـ Safari"}
          </button>
        </section>
      ) : where === "ios" ? (
        <section className="app-install__card">
          <h2>ثلاث خطوات على الآيفون</h2>
          <ol className="app-install__steps">
            <li>
              اضغطوا زر المشاركة <IconShare /> (إذا ما تشوفونه، اضغطوا <b>•••</b> أول).
            </li>
            <li>
              اختاروا <b>«إضافة إلى الشاشة الرئيسية»</b> <IconPlus /> (Add to Home Screen). إذا ما بيّن، انزلوا بالقائمة.
            </li>
            <li>
              إذا طلع خيار <b>«فتح كتطبيق ويب»</b> خلّوه مشغّل، واضغطوا <b>«إضافة»</b>.
            </li>
            <li>افتحوا ÉLUE من الشاشة الرئيسية.</li>
          </ol>
          {gift && <p className="app-install__after">أول ما تفتحونه يطلعلكم طلب الإشعارات: وافقوا، ويوصلكم إشعار بكود التوصيل المجاني. الكود يشتغل من التطبيق والإشعارات مفعّلة.</p>}
        </section>
      ) : where === "ios-browser" ? (
        <section className="app-install__card">
          <h2>من {browser} على الآيفون</h2>
          <ol className="app-install__steps">
            <li>
              اضغطوا زر المشاركة <IconShare /> اللي جوّه شريط العنوان فوق.
            </li>
            <li>
              اختاروا <b>«إضافة إلى الشاشة الرئيسية»</b> <IconPlus /> (Add to Home Screen). إذا ما بيّن، انزلوا بالقائمة.
            </li>
            <li>
              إذا طلع خيار <b>«فتح كتطبيق ويب»</b> خلّوه مشغّل، واضغطوا <b>«إضافة»</b>.
            </li>
            <li>افتحوا ÉLUE من الشاشة الرئيسية.</li>
          </ol>
          {gift && <p className="app-install__after">أول ما تفتحونه يطلعلكم طلب الإشعارات: وافقوا، ويوصلكم إشعار بكود التوصيل المجاني. الكود يشتغل من التطبيق والإشعارات مفعّلة.</p>}
        </section>
      ) : where === "android" ? (
        <section className="app-install__card">
          {prompt ? (
            <>
              <h2>بضغطة وحدة</h2>
              <button type="button" className="btn btn--full" onClick={() => void install()}>
                نزّلوا التطبيق
              </button>
            </>
          ) : (
            <>
              <h2>خطوتين على الأندرويد</h2>
              <ol className="app-install__steps">
                <li>
                  اضغطوا <b>⋮</b> فوق بالمتصفح.
                </li>
                <li>
                  اختاروا <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.
                </li>
              </ol>
            </>
          )}
          {gift && <p className="app-install__after">افتحوا ÉLUE من الشاشة الرئيسية، وافقوا على الإشعارات، ويوصلكم إشعار بكود التوصيل المجاني. الكود يشتغل من التطبيق والإشعارات مفعّلة.</p>}
        </section>
      ) : (
        <section className="app-install__card">
          <h2>افتحوا الرابط على موبايلكم</h2>
          <p dir="ltr" className="app-install__url">
            {host}/app
          </p>
          <button type="button" className="btn btn--quiet btn--full" onClick={() => void copyLink()}>
            {copied ? "انتسخ" : "نسخ الرابط"}
          </button>
        </section>
      )}
    </div>
  );
}
