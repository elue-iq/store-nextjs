"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { appGiftOn, isStandalone } from "@/lib/app-push";
import { site } from "@/lib/site";

// The bar at the top of every page: the few things a customer must know, very short.
// Wide screens: side by side. Phones: one at a time, changing every few seconds.
// (The full cold-chain note still goes in every message and invoice sent to the customer.)
type Item = { text: string; href?: string };

export function ColdBanner() {
  const auth = useAuth();
  const [appOffer, setAppOffer] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => setAppOffer(appGiftOn() && !isStandalone()), []);

  const items: Item[] = [
    ...(appOffer && !auth.isAdmin ? [{ text: `${site.appGift.title} من التطبيق`, href: "/app" }] : []),
    { text: "توصيل نفس اليوم ببغداد" },
    { text: "خارج بغداد يوصلكم باچر" },
    { text: "الدفع عند الاستلام" },
    { text: site.coldNote.banner },
  ];

  useEffect(() => {
    const t = setInterval(() => setI((n) => n + 1), 3500);
    return () => clearInterval(t);
  }, []);

  const current = items[i % items.length];
  return (
    <aside className="top-info" aria-label="معلومات الطلب">
      {/* Wide screens: all side by side. */}
      <ul className="top-info__list">
        {items.map((it) => (
          <li key={it.text}>{it.href ? <Link href={it.href}>{it.text}</Link> : it.text}</li>
        ))}
      </ul>
      {/* Phones: one at a time (a fresh element each time, so two never overlap). */}
      <p className="top-info__one" key={current.text}>
        {current.href ? <Link href={current.href}>{current.text}</Link> : current.text}
      </p>
    </aside>
  );
}
