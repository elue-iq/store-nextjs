"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { appGiftOn, chromeIntent, inAppBrowser, isAndroid, isIos, isStandalone } from "@/lib/app-push";
import { site } from "@/lib/site";
import { flushNow, track } from "@/lib/track";

// On the website (not the installed app), on a phone: a popup with the free-delivery offer from
// the app and one button: iPhone → the App Store, Android → the install steps (/app). Once a week in Safari/Chrome; inside
// Instagram/Facebook/TikTok's own browser on every visit (nothing can be installed there, so
// each visit is a new chance). Never in the installed app, for the team, at checkout, or on /app.
// ?offer=1 shows it again; ?debug=app shows what the page sees (for testing).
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
  const [sheet, setSheet] = useState(false);
  const [diag, setDiag] = useState<Record<string, string | number | boolean> | null>(null);
  const quiet = QUIET.includes(pathname) || pathname.startsWith("/admin");

  // Shown without waiting for the sign-in check (slow in Instagram's browser); hidden for the
  // team once it is known. ?offer=1 shows it again (for testing).
  // Before the first paint after the page loads (no delay), so it appears right away.
  useLayoutEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const forced = q.get("offer") === "1";
    const inApp = inAppBrowser();
    const phone = isIos() || isAndroid();
    const closedDaysAgo = Math.round((since(SHEET_KEY) / 86_400_000) * 10) / 10;
    const reason = !appGiftOn()
      ? "gift off"
      : isStandalone()
        ? "installed app"
        : quiet
          ? "quiet page"
          : forced
            ? "forced"
            : !phone
              ? "not a phone"
              : !inApp && since(SHEET_KEY) < WEEK
                ? "closed this week"
                : "show";
    if (q.get("debug") === "app") {
      setDiag({
        version: "offer-v4",
        reason,
        inApp: inApp ?? "no",
        iPhone: isIos(),
        android: isAndroid(),
        standaloneMedia: window.matchMedia("(display-mode: standalone)").matches,
        navStandalone: String((navigator as Navigator & { standalone?: boolean }).standalone),
        giftOn: appGiftOn(),
        quiet,
        closedDaysAgo: Number.isFinite(closedDaysAgo) ? closedDaysAgo : "never",
        ua: navigator.userAgent.slice(0, 140),
      });
    }
    if (reason !== "show" && reason !== "forced") return;
    setSheet(true);
    track("offer_shown", { data: inApp ?? undefined });
  }, [quiet]);

  useEffect(() => {
    if (diag) setDiag((d) => (d ? { ...d, admin: auth.isAdmin, auth: auth.status, sheet } : d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.isAdmin, auth.status, sheet, diag === null]);

  const panel = diag && (
    <pre className="app-offer-debug" dir="ltr">
      {Object.entries(diag)
        .map(([k, v]) => `${k}: ${v}`)
        .join("\n")}
    </pre>
  );

  if (auth.isAdmin || quiet) return panel || null;

  function closeSheet() {
    mark(SHEET_KEY);
    setSheet(false);
  }

  return (
    <>
      {panel}
      {sheet && (
        <div className="app-welcome" role="dialog" aria-modal="true" aria-labelledby="app-offer-title" onClick={closeSheet}>
          <div className="app-welcome__sheet" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="app-welcome__close" onClick={closeSheet} aria-label="إغلاق">
              ✕
            </button>
            <h2 id="app-offer-title">حمّلوا التطبيق واحصلوا على {site.appGift.title}</h2>
            <p className="app-offer__when">{site.appGift.days * 24} ساعة تبدي من تفتحون التطبيق</p>
            <div className="app-welcome__actions">
              <button
                type="button"
                className="btn btn--full"
                onClick={() => {
                  mark(SHEET_KEY);
                  setSheet(false);
                  track("offer_click", { data: inAppBrowser() ?? undefined });
                  flushNow();
                  // iPhone (Safari or inside Instagram): straight to the App Store. Android inside
                  // Instagram/Facebook: straight to Chrome. Elsewhere: the install steps.
                  if (isIos()) window.location.href = site.appStoreUrl;
                  else if (inAppBrowser() && isAndroid()) window.location.href = chromeIntent(window.location.host);
                  else router.push("/app");
                }}
              >
                أريد {site.appGift.title}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
