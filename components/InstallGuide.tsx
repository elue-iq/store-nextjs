"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { appGiftOn, chromeIntent, inAppBrowser, isAndroid, isIos, isStandalone } from "@/lib/app-push";
import { site } from "@/lib/site";

// The install page (/app): only the steps for the visitor's phone, as short as possible.
// Inside Instagram/Facebook/TikTok the app cannot be installed, so first: open in the browser.
type Where = "loading" | "installed" | "inapp" | "ios" | "android" | "desktop";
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
  const [host, setHost] = useState("elue-iq.com");
  const [android, setAndroid] = useState(false);

  useEffect(() => {
    setHost(window.location.host);
    setAndroid(isAndroid());
    setWhere(isStandalone() ? "installed" : inAppBrowser() ? "inapp" : isIos() ? "ios" : isAndroid() ? "android" : "desktop");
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

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice?.catch(() => null);
    if (choice?.outcome === "accepted") setInstalled(true);
    setPrompt(null);
  }

  return (
    <div className="app-install">
      <header className="app-install__head">
        <Image src="/app/v2/icon-512.png" alt="" width={88} height={88} className="app-install__logo" priority />
        <h1>تطبيق ÉLUE</h1>
        {appGiftOn() && <p>نزّلوه وخذوا {site.appGift.title}</p>}
      </header>

      {where === "loading" ? null : where === "installed" || installed ? (
        <section className="app-install__card">
          <h2>{installed ? "افتحوا ÉLUE من الشاشة الرئيسية" : "التطبيق نازل عندكم"}</h2>
          {!installed && (
            <Link href="/" className="btn btn--full">
              اطلبوا هسه
            </Link>
          )}
        </section>
      ) : where === "inapp" ? (
        android ? (
          <section className="app-install__card">
            <a className="btn btn--full" href={chromeIntent(host)}>
              افتحوا بالمتصفح
            </a>
          </section>
        ) : (
          // iPhone inside Instagram: nothing can open Safari for them, so two pictures of
          // Instagram's own screens show where to tap (its layout, so drawn left to right).
          <section className="app-shot" aria-label="افتحوا الصفحة بالمتصفح">
            <div className="app-shot__step">
              <span className="app-shot__num">1</span>
              <div className="app-shot__bar" dir="ltr" aria-hidden="true">
                <span className="app-shot__round">✕</span>
                <span className="app-shot__round">‹</span>
                <span className="app-shot__url">
                  <b>🔒 {host}</b>
                  <small>Instagram</small>
                </span>
                <span className="app-shot__round app-shot__round--tap">•••</span>
              </div>
            </div>
            <div className="app-shot__step">
              <span className="app-shot__num">2</span>
              <div className="app-shot__menu" dir="ltr" aria-hidden="true">
                <span className="app-shot__row app-shot__row--blank" />
                <span className="app-shot__row app-shot__row--tap">Open in external browser</span>
                <span className="app-shot__row app-shot__row--blank" />
              </div>
              <p className="app-shot__alt">أو: فتح في المتصفح</p>
            </div>
          </section>
        )
      ) : where === "ios" ? (
        <section className="app-install__card">
          <ol className="app-install__steps app-install__steps--big">
            <li>
              زر المشاركة <IconShare />
            </li>
            <li>
              <b>«إضافة إلى الشاشة الرئيسية»</b> <IconPlus />
            </li>
            <li>افتحوا ÉLUE من الشاشة</li>
          </ol>
        </section>
      ) : where === "android" ? (
        <section className="app-install__card">
          {prompt ? (
            <button type="button" className="btn btn--full" onClick={() => void install()}>
              نزّلوا التطبيق
            </button>
          ) : (
            <ol className="app-install__steps app-install__steps--big">
              <li>
                اضغطوا <b>⋮</b> فوق
              </li>
              <li>
                <b>«تثبيت التطبيق»</b>
              </li>
              <li>افتحوا ÉLUE من الشاشة</li>
            </ol>
          )}
        </section>
      ) : (
        <section className="app-install__card">
          <h2>افتحوا الرابط على موبايلكم</h2>
          <p dir="ltr" className="app-install__url">
            {host}/app
          </p>
        </section>
      )}
    </div>
  );
}
