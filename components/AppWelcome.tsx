"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { useCart } from "./CartProvider";
import { normalizeCode } from "@/lib/coupons";
import {
  appGiftOn,
  currentSubscription,
  isStandalone,
  pushSupported,
  resubscribeIfNeeded,
  saveSubscription,
  turnOnPush,
  type AppGift,
} from "@/lib/app-push";
import { site } from "@/lib/site";

// The installed app's first open: a sheet asking to turn on notifications, with the thank-you
// code (free delivery on the next order), put straight into the cart. «Not now» asks again in
// three days. Also links this phone's notifications to the account once the customer signs in.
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
  const [gift, setGift] = useState<AppGift | null>(null);
  const [copied, setCopied] = useState(false);

  // The first open of the installed app (or the first after «not now» expired).
  useEffect(() => {
    if (auth.status === "loading" || auth.isAdmin) return;
    if (!isStandalone() || !pushSupported()) return;
    if (Notification.permission !== "default") return;
    const snoozed = Number(read(SNOOZE_KEY) ?? 0);
    if (snoozed && Date.now() - snoozed < SNOOZE_MS) return;
    const t = setTimeout(() => setOpen(true), 900);
    return () => clearTimeout(t);
  }, [auth.status, auth.isAdmin]);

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
      const sub = await currentSubscription();
      if (!sub) return;
      await saveSubscription(sub, true);
      write(LINKED_KEY, auth.owner);
    })().catch((err) => console.error("linking notifications failed", err));
  }, [auth.status, auth.isAdmin, auth.owner]);

  if (!open) return null;

  const signedIn = auth.status === "signedIn";
  const withGift = appGiftOn();

  async function turnOn() {
    setStep("busy");
    try {
      const r = await turnOnPush(signedIn);
      if (r.permission !== "granted") {
        setStep(r.permission === "denied" ? "denied" : "ask");
        return;
      }
      if (signedIn) write(LINKED_KEY, auth.owner);
      if (r.gift) {
        setGift(r.gift);
        // Applied at checkout without typing (unless the customer already chose another code).
        if (!cart.couponCode || cart.couponCode === "-") cart.setCouponCode(r.gift.code);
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

  async function copy() {
    if (!gift) return;
    try {
      await navigator.clipboard.writeText(gift.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  return (
    <div className="app-welcome" role="dialog" aria-modal="true" aria-labelledby="app-welcome-title">
      <div className="app-welcome__sheet">
        {step === "done" ? (
          <>
            <h2 id="app-welcome-title">تم، الإشعارات شغّالة</h2>
            {gift ? (
              <>
                <p>
                  دزّينالكم إشعار بهديتكم: {gift.title} على طلبكم الجاي من التطبيق. الكود بالسلة ويتطبّق وحده، وتبقى الإشعارات
                  مفعّلة حتى يشتغل.
                </p>
                <button type="button" className="app-welcome__code" onClick={() => void copy()} dir="ltr">
                  {gift.code}
                  <small>{copied ? "انتسخ" : "نسخ"}</small>
                </button>
              </>
            ) : (
              <p>راح نخبركم بطلباتكم وعروضنا أول بأول.</p>
            )}
            <div className="app-welcome__actions">
              <Link href="/#flavors" className="btn btn--full" onClick={() => setOpen(false)}>
                يلا نطلب
              </Link>
            </div>
          </>
        ) : step === "denied" ? (
          <>
            <h2 id="app-welcome-title">الإشعارات مطفّية</h2>
            <p>تكدرون تشغّلونها من إعدادات الموبايل ← ÉLUE ← الإشعارات، وبعدها من «حسابي» تاخذون الكود.</p>
            <div className="app-welcome__actions">
              <button type="button" className="btn btn--quiet btn--full" onClick={later}>
                تمام
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="app-welcome-title">هلا بيكم بتطبيق ÉLUE</h2>
            <p>
              {withGift
                ? `فعّلوا الإشعارات وخذوا ${site.appGift.title} على طلبكم الجاي. ونخبركم بطلباتكم وعروضنا أول بأول.`
                : "فعّلوا الإشعارات حتى نخبركم بطلباتكم وعروضنا أول بأول."}
            </p>
            {step === "error" && <p className="app-welcome__note">ما زبطت هالمرة. جرّبوا مرة ثانية.</p>}
            <div className="app-welcome__actions">
              <button type="button" className="btn btn--full" onClick={() => void turnOn()} disabled={step === "busy"}>
                {step === "busy" ? "لحظة…" : "تفعيل الإشعارات"}
              </button>
              <button type="button" className="btn btn--quiet btn--full" onClick={later} disabled={step === "busy"}>
                مو هسه
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
