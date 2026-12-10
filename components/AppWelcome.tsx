"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { useCart } from "./CartProvider";
import { normalizeCode } from "@/lib/coupons";
import {
  appGiftOn,
  isStandalone,
  pushSupported,
  resubscribeIfNeeded,
  linkThisPhone,
  pushPermission,
  turnOnPush,
} from "@/lib/app-push";
import { site } from "@/lib/site";
import { isNativeApp, isNativeUa, openNotificationTaps } from "@/lib/native-push";
import { Countdown, useAppGift } from "./AppGiftProvider";

// The installed app's first open: a sheet asking to turn on notifications. With the app gift,
// the server sends the gift notification and the code goes straight into the cart (the customer
// never sees or types it). «Not now» asks again in three days. Also links this phone's
// notifications to the account once the customer signs in.
const SNOOZE_KEY = "elue.appWelcome.snooze";
const LINKED_KEY = "elue.push.linkedOwner";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

type Step = "ask" | "busy" | "done" | "denied" | "error";

export function AppWelcome() {
  const auth = useAuth();
  const cart = useCart();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("ask");
  const [gift, setGift] = useState(false);
  const appGift = useAppGift();

  // The first open of the installed app (or the first after «not now» expired).
  useEffect(() => {
    if (auth.status === "loading" || auth.isAdmin) return;
    if (!isStandalone() || !pushSupported()) return;
    const snoozed = Number(read(SNOOZE_KEY) ?? 0);
    if (snoozed && Date.now() - snoozed < SNOOZE_MS) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    void pushPermission().then((p) => {
      if (p !== "default" || gone) return;
      t = setTimeout(() => setOpen(true), 900);
    });
    return () => {
      gone = true;
      if (t) clearTimeout(t);
    };
  }, [auth.status, auth.isAdmin]);

  // The App Store app: a tap on a notification opens its page.
  useEffect(() => openNotificationTaps(), []);

  // The App Store app: the gift is for ordering from the app, never for turning notifications on
  // (Apple, guideline 3.2.2). While its clock runs, the code goes into the cart by itself.
  useEffect(() => {
    if (!(isNativeApp() || isNativeUa()) || !appGiftOn() || !appGift.running) return;
    if (!cart.couponCode || cart.couponCode === "-") cart.setCouponCode(site.appGift.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appGift.running]);

  // A link with ?coupon=CODE (the gift notification opens one): the code goes into the cart.
  useEffect(() => {
    const code = normalizeCode(new URLSearchParams(window.location.search).get("coupon") ?? "");
    if (code) cart.setCouponCode(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The installed app, notifications allowed but the phone's subscription is gone: renew it.
  useEffect(() => {
    if (auth.status === "loading" || auth.isAdmin) return;
    resubscribeIfNeeded(auth.status === "signedIn").catch((err) => console.error("renewing notifications failed", err));
  }, [auth.status, auth.isAdmin]);

  // Signed in on a phone whose notifications are on: link the phone to the account (once).
  useEffect(() => {
    if (auth.status !== "signedIn" || auth.isAdmin || !auth.owner) return;
    if (read(LINKED_KEY) === auth.owner) return;
    (async () => {
      if (!(await linkThisPhone())) return;
      write(LINKED_KEY, auth.owner);
    })().catch((err) => console.error("linking notifications failed", err));
  }, [auth.status, auth.isAdmin, auth.owner]);

  if (!open) return null;

  const signedIn = auth.status === "signedIn";
  // The App Store app asks for notifications on their own, saying they include offers and can be
  // turned off (Apple, guidelines 3.2.2 and 4.5.4).
  const native = isNativeApp() || isNativeUa();
  // The gift is offered while its clock (from the app's first open) is still running.
  const withGift = !native && appGiftOn() && (appGift.clock ? appGift.running : true);
  const endsAt = appGift.clock?.endsAt ?? 0;

  async function turnOn() {
    setStep("busy");
    try {
      const r = await turnOnPush(signedIn);
      if (r.permission !== "granted") {
        setStep(r.permission === "denied" ? "denied" : "ask");
        return;
      }
      if (signedIn) write(LINKED_KEY, auth.owner);
      appGift.refresh();
      if (r.giftSent) {
        setGift(true);
        // Applied at checkout without typing (unless the customer already chose another code).
        if (!cart.couponCode || cart.couponCode === "-") cart.setCouponCode(site.appGift.code);
      }
      setStep("done");
    } catch (err) {
      console.error("turning on notifications failed", err);
      setStep("error");
    }
  }

  function later() {
    write(SNOOZE_KEY, String(Date.now()));
    setOpen(false);
  }

  return (
    <div className="app-welcome" role="dialog" aria-modal="true" aria-labelledby="app-welcome-title">
      <div className="app-welcome__sheet">
        {step === "done" ? (
          <>
            <h2 id="app-welcome-title">{gift ? `${site.appGift.title} مفعّل` : "تم"}</h2>
            {gift ? (
              <p>
                على طلبكم من التطبيق. ينتهي بعد {endsAt ? <Countdown until={endsAt} /> : `${site.appGift.days * 24} ساعة`}
              </p>
            ) : (
              <p>{native ? "راح نخبركم بطلباتكم وعروضنا." : "راح نخبركم بطلباتكم."}</p>
            )}
            <div className="app-welcome__actions">
              <Link href="/#flavors" className="btn btn--full" onClick={() => setOpen(false)}>
                اطلبوا هسه
              </Link>
            </div>
          </>
        ) : step === "denied" ? (
          <>
            <h2 id="app-welcome-title">الإشعارات مطفّية</h2>
            <p>شغّلوها من الإعدادات ← ÉLUE ← الإشعارات.</p>
            <div className="app-welcome__actions">
              <button type="button" className="btn btn--quiet btn--full" onClick={later}>
                تمام
              </button>
            </div>
          </>
        ) : (
          <>
            <button type="button" className="app-welcome__close" onClick={later} disabled={step === "busy"} aria-label="إغلاق">
              ✕
            </button>
            <h2 id="app-welcome-title">{withGift ? site.appGift.title : "هلا بيكم"}</h2>
            <p>
              {withGift
                ? "فعّلوا الإشعارات وينطبق على طلبكم."
                : native
                  ? "فعّلوا الإشعارات حتى نخبركم بطلباتكم وعروضنا."
                  : "فعّلوا الإشعارات حتى نخبركم بطلباتكم."}
            </p>
            {native && <p className="app-welcome__fine">تكدرون توقفونها من حسابي.</p>}
            {withGift && endsAt > 0 && (
              <p className="app-welcome__clock">
                ينتهي بعد <Countdown until={endsAt} />
              </p>
            )}
            {step === "error" && <p className="app-welcome__note">ما زبطت. جرّبوا مرة ثانية.</p>}
            <div className="app-welcome__actions">
              <button type="button" className="btn btn--full" onClick={() => void turnOn()} disabled={step === "busy"}>
                {step === "busy" ? "لحظة…" : "تفعيل الإشعارات"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
