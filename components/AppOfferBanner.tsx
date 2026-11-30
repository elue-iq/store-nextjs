"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { appGiftOn, isStandalone } from "@/lib/app-push";
import { site } from "@/lib/site";

// On the website (not the installed app): an optional offer, free delivery from the app, with
// a link to the install steps (/app). Closing it hides it for a week.
const KEY = "elue.appOffer.closed";
const WEEK = 7 * 24 * 60 * 60 * 1000;

export function AppOfferBanner() {
  const auth = useAuth();
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!appGiftOn() || isStandalone()) return;
    let closed = 0;
    try {
      closed = Number(localStorage.getItem(KEY) ?? 0);
    } catch {}
    setShow(!closed || Date.now() - closed > WEEK);
  }, []);

  if (!show || auth.isAdmin || pathname === "/app" || pathname.startsWith("/admin")) return null;

  function close() {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
    setShow(false);
  }

  return (
    <aside className="app-offer" aria-label="عرض التطبيق">
      <Link href="/app" className="app-offer__link">
        {site.appGift.title} على طلبكم الجاي من تطبيق ÉLUE. <u>شلون؟</u>
      </Link>
      <button type="button" className="app-offer__close" onClick={close} aria-label="إخفاء">
        ×
      </button>
    </aside>
  );
}
