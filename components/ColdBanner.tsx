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
    { text: `اطلبوا قبل ${site.deliveryCutoff} · يوصلكم باچر` },
    { text: "الدفع عند الاستلام" },
    { text: site.coldNote.banner },
  ];

  useEffect(() => {
    const t = setInterval(() => setI((n) => n + 1), 3500);
    return () => clearInterval(t);
  }, []);

  const current = i % items.length;
  return (
    <aside className="top-info" aria-label="معلومات الطلب">
      <ul className="top-info__list">
        {items.map((it, n) => (
          <li key={it.text} className={n === current ? "top-info__item is-current" : "top-info__item"}>
            {it.href ? <Link href={it.href}>{it.text}</Link> : it.text}
          </li>
        ))}
      </ul>
    </aside>
  );
}
