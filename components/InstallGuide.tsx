"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { appGiftOn, chromeIntent, inAppBrowser, isAndroid, isIos, isStandalone } from "@/lib/app-push";
import { site } from "@/lib/site";
import { track } from "@/lib/track";

// The install page (/app): only the steps for the visitor's phone, as short as possible.
// Inside Instagram/Facebook/TikTok the app cannot be installed, so first: open in the browser.
type Where = "loading" | "installed" | "inapp" | "ios" | "android" | "desktop";
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

// Real screenshots of Instagram's in-app browser on iPhone (public/app/guide), one set per
// Instagram language, so the visitor sees exactly their own screens. `tap` is the ring on the
// spot to tap, in % of the picture: centre x/y, width w (and height h for a row).
type Shot = { src: string; w: number; h: number; menu?: boolean; tap: { x: number; y: number; w: number; h?: number } };
const IG_SHOTS: Record<string, Shot[]> = {
  en: [
    { src: "/app/guide/ig-bar.webp", w: 900, h: 122, tap: { x: 90.5, y: 50, w: 12 } },
    { src: "/app/guide/ig-menu.webp", w: 601, h: 711, menu: true, tap: { x: 50, y: 14.6, w: 91, h: 20 } },
  ],
  ar: [], // Arabic Instagram screenshots go here; until then Arabic phones see the English set
};

// Instagram's language: its iPhone user agent carries it ("…; ar_IQ; ar; scale=…").
function igLang(): string {
  const inside = navigator.userAgent.match(/Instagram [^(]*\(([^)]*)\)/)?.[1] ?? "";
  const token = inside.split(";").map((s) => s.trim()).find((s) => /^[a-z]{2,3}_[A-Za-z]{2,4}$/.test(s));
  return (token ?? navigator.language ?? "en").slice(0, 2).toLowerCase();
}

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
  const [shots, setShots] = useState<Shot[]>(IG_SHOTS.en);

  useEffect(() => {
    setHost(window.location.host);
    setAndroid(isAndroid());
    track("install_page", { data: inAppBrowser() ?? (isStandalone() ? "installed" : isIos() ? "ios" : isAndroid() ? "android" : "desktop") });
    const own = IG_SHOTS[igLang()];
    if (own?.length) setShots(own);
    const w: Where = isStandalone() ? "installed" : isIos() ? "ios" : inAppBrowser() ? "inapp" : isAndroid() ? "android" : "desktop";
    setWhere(w);
    // iPhone: the real app is on the App Store, so /app goes straight there (the button below
    // stays in case the App Store doesn't open, e.g. some in-app browsers).
    if (w === "ios") window.location.href = site.appStoreUrl;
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
          // iPhone inside Instagram: nothing can open Safari for them, so real screenshots of
          // Instagram's screens, with a ring on the spot to tap.
          <section className="app-shot" aria-label="افتحوا الصفحة بالمتصفح">
            {shots.map((shot, i) => (
              <div className="app-shot__step" key={shot.src}>
                <span className="app-shot__num">{i + 1}</span>
                <div className={shot.menu ? "app-shot__pic app-shot__pic--menu" : "app-shot__pic"}>
                  <Image src={shot.src} width={shot.w} height={shot.h} alt="" unoptimized />
                  <span
                    className="app-shot__tap"
                    style={{
                      left: `${shot.tap.x}%`,
                      top: `${shot.tap.y}%`,
                      width: `${shot.tap.w}%`,
                      ...(shot.tap.h ? { height: `${shot.tap.h}%`, aspectRatio: "auto", borderRadius: 12 } : {}),
                    }}
                  />
                </div>
              </div>
            ))}
          </section>
        )
      ) : where === "ios" ? (
        <section className="app-install__card">
          <a className="btn btn--full" href={site.appStoreUrl} onClick={() => track("offer_click", { data: "appstore" })}>
            نزّلوه من App Store
          </a>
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
