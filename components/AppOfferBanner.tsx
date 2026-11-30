"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { appGiftOn, isAndroid, isIos, isStandalone } from "@/lib/app-push";
import { site } from "@/lib/site";

// On the website (not the installed app), the free-delivery offer from the app:
// - on a phone, once a week, a popup with one button to the install steps (/app);
// - a slim banner at the top (closing it hides it for a week).
// Never in the installed app, for the team, at checkout, or on /app itself.
const BANNER_KEY = "elue.appOffer.closed";
const SHEET_KEY = "elue.appOffer.sheetClosed";
const WEEK = 7 * 24 * 60 * 60 * 1000;
const QUIET = ["/app", "/order", "/order/paid", "/review", "/courier", "/links"];

const since = (key: string) => {
  try {
    return Date.now() - Number(localStorage.getItem(key) ?? 0);
  } catch {
    return Infinity;
  }
};
const mark = (key: string) => {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {}
};

export function AppOfferBanner() {
  const auth = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [banner, setBanner] = useState(false);
  const [sheet, setSheet] = useState(false);
  const quiet = QUIET.includes(pathname) || pathname.startsWith("/admin");

  useEffect(() => {
    if (!appGiftOn() || isStandalone()) return;
    setBanner(since(BANNER_KEY) > WEEK);
  }, []);

  useEffect(() => {
    if (!appGiftOn() || isStandalone() || quiet || auth.status === "loading" || auth.isAdmin) return;
    if (!(isIos() || isAndroid()) || since(SHEET_KEY) < WEEK) return;
    const t = setTimeout(() => setSheet(true), 2500);
    return () => clearTimeout(t);
  }, [quiet, auth.status, auth.isAdmin]);

  if (auth.isAdmin || quiet) return null;

  function closeSheet() {
    mark(SHEET_KEY);
    setSheet(false);
  }

  return (
    <>
      {banner && (
        <aside className="app-offer" aria-label="عرض التطبيق">
          <Link href="/app" className="app-offer__link">
            {site.appGift.title} على طلبكم الجاي من تطبيق ÉLUE. <u>شلون؟</u>
          </Link>
          <button
            type="button"
            className="app-offer__close"
            onClick={() => {
              mark(BANNER_KEY);
              setBanner(false);
            }}
            aria-label="إخفاء"
          >
            ×
          </button>
        </aside>
      )}
      {sheet && (
        <div className="app-welcome" role="dialog" aria-modal="true" aria-labelledby="app-offer-title" onClick={closeSheet}>
          <div className="app-welcome__sheet" onClick={(e) => e.stopPropagation()}>
            <h2 id="app-offer-title">عندكم {site.appGift.title}</h2>
            <p>نزّلوا تطبيق ÉLUE على موبايلكم، فعّلوا الإشعارات، ويوصلكم كود {site.appGift.title} لطلبكم الجاي. تاخذ أقل من دقيقة.</p>
            <div className="app-welcome__actions">
              <button
                type="button"
                className="btn btn--full"
                onClick={() => {
                  mark(SHEET_KEY);
                  setSheet(false);
                  router.push("/app");
                }}
              >
                أريد {site.appGift.title}
              </button>
              <button type="button" className="btn btn--quiet btn--full" onClick={closeSheet}>
                مو هسه
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
