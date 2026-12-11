"use client";

// The cart bar at the bottom of the shop (home, product pages, reviews) once something is in
// the cart, like delivery apps: what the cart already gets (a coupon the server accepts: the app
// gift, a creator's code…) or how far it is from free delivery (one step per jar), then the jar
// count, «عرض السلة» and the total. Hidden on the cart page itself and in the team's screens.

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useCart } from "./CartProvider";
import { useStock } from "./StockProvider";
import { useAuth } from "./AuthProvider";
import { useQuote, type Quote } from "./CouponBox";
import { appDeviceNow } from "@/lib/app-push";
import { priceCart } from "@/lib/order-text";
import { formatIQD, freeDeliveryFor, site } from "@/lib/site";
import { Countdown, useAppGift } from "./AppGiftProvider";

const SHOP = (path: string) => path === "/" || path.startsWith("/products/") || path === "/reviews";

// A coupon the server accepted for this cart (null: none, or not accepted).
export type CartDeal = { label: string; free: boolean; app?: boolean };

export function dealOf(quote: Quote | null): CartDeal | null {
  if (!quote?.coupon?.ok) return null;
  const label = quote.coupon.code === site.appGift.code ? "هدية التطبيق" : (quote.coupon.label ?? "");
  return { label, free: quote.freeDelivery, app: quote.coupon.code === site.appGift.code };
}

// The cart's coupon as the server sees it (the same inputs as the checkout), so the bar never
// promises «أضيفوا علبتين…» to someone whose delivery is already free.
function useCartDeal(active: boolean): { deal: CartDeal | null; pending: boolean } {
  const cart = useCart();
  const auth = useAuth();
  const couponCode = cart.couponCode === "-" ? "" : cart.couponCode || cart.refCoupon?.code || "";
  const [appDevice, setAppDevice] = useState<string | null>(null);
  const [appChecked, setAppChecked] = useState(false);
  useEffect(() => {
    const check = () =>
      void appDeviceNow().then((d) => {
        setAppDevice(d);
        setAppChecked(true);
      });
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  const enabled = active && Boolean(couponCode) && cart.ready && cart.count > 0 && auth.status !== "loading" && appChecked;
  const { quote, loading } = useQuote({
    items: cart.items,
    couponCode,
    refCode: cart.ref,
    signedIn: auth.status === "signedIn" && !auth.isAdmin,
    appDevice,
    enabled,
  });
  return { deal: enabled ? dealOf(quote) : null, pending: Boolean(couponCode) && (!appChecked || (loading && !quote)) };
}

// «أضيفوا علبة وحدة» … the same wording as the cart page; with a coupon, what it gives.
// amount: the products' total at the customer's prices (free delivery from site.freeDeliveryMinIQD).
export function FreeDeliveryProgress({ amount, deal = null, pending = false }: { amount: number; deal?: CartDeal | null; pending?: boolean }) {
  const need = site.freeDeliveryMinIQD;
  const left = Math.max(0, need - amount);
  const done = Boolean(deal?.free) || freeDeliveryFor(amount);
  const extra = deal && deal.label && deal.label !== "توصيل مجاني" ? deal.label : "";
  const appGift = useAppGift();
  const until = deal?.app && appGift.running && appGift.clock ? appGift.clock.endsAt : 0;
  return (
    <div className={`free-progress${done ? " is-done" : ""}`} role="status" aria-live="polite">
      {pending ? (
        <p aria-hidden="true">&nbsp;</p>
      ) : done ? (
        <p>
          <span aria-hidden="true">✓ </span>التوصيل مجاني لطلبكم{extra ? ` · ${extra}` : ""}
          {until > 0 && (
            <>
              {" · "}
              <Countdown until={until} />
            </>
          )}
        </p>
      ) : (
        <>
          {deal && (
            <p>
              <span aria-hidden="true">✓ </span>
              {deal.label} مفعّل
            </p>
          )}
          <p>
            أضيفوا <strong>{formatIQD(left)}</strong> ويصير التوصيل مجاني
          </p>
        </>
      )}
      {!(done && deal?.free && !freeDeliveryFor(amount)) && (
        <span className="free-progress__steps" aria-hidden="true">
          {/* Three steps of 15,000 (one truffle jar each, or any mix of products). */}
          {Array.from({ length: 3 }, (_, i) => (
            <i key={i} className={done || amount >= ((i + 1) * need) / 3 ? "is-on" : undefined} />
          ))}
        </span>
      )}
    </div>
  );
}

export function CartBar() {
  const pathname = usePathname();
  const cart = useCart();
  const stock = useStock();
  const { deal, pending } = useCartDeal(SHOP(pathname));
  if (!SHOP(pathname) || cart.count < 1) return null;
  const { total } = priceCart(cart.items, undefined, stock.priceOf);
  return (
    <>
      <div className="cart-bar-space" aria-hidden="true" />
      <div className="cart-bar">
        <FreeDeliveryProgress amount={total} deal={deal} pending={pending} />
        <Link href="/order" className="cart-bar__go">
          <span className="cart-bar__count">{cart.count}</span>
          <span className="cart-bar__label">عرض السلة</span>
          <span className="cart-bar__total">{formatIQD(total)}</span>
        </Link>
      </div>
    </>
  );
}
