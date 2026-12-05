"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { dataClient } from "@/lib/data";
import { parseJsonResult } from "@/lib/json-result";
import { appGiftOn, isStandalone } from "@/lib/app-push";
import { visitorId } from "@/lib/track";

// The app gift's clock in the installed app: 48 h from the first time the app opened on this
// phone, kept by the server (appGiftStatus), so reopening the app never restarts it; signed in,
// the customer's earliest phone. `running` = still open and not used yet. Outside the installed
// app there is no clock (the website only says it starts when the app opens).

export type AppGiftClock = { endsAt: number; used: boolean };
type Ctx = { clock: AppGiftClock | null; running: boolean; refresh: () => void };

const AppGiftCtx = createContext<Ctx>({ clock: null, running: false, refresh: () => {} });
export const useAppGift = () => useContext(AppGiftCtx);

const KEY = "elue.appGift.clock";

export function AppGiftProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const [clock, setClock] = useState<AppGiftClock | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(() => {
    if (!isStandalone() || !appGiftOn() || auth.status === "loading" || auth.isAdmin) return;
    // Never breaks the app: an older backend without appGiftStatus just shows no clock.
    const call = (dataClient.mutations as { appGiftStatus?: typeof dataClient.mutations.appGiftStatus }).appGiftStatus;
    if (typeof call !== "function") return;
    void Promise.resolve()
      .then(() => call({ visitor: visitorId() }, { authMode: auth.status === "signedIn" ? "userPool" : "apiKey" }))
      .then(({ data, errors }) => {
        if (errors?.length) throw new Error(errors[0].message);
        const r = parseJsonResult<{ on?: boolean; endsAt?: string; used?: boolean }>(data);
        if (!r?.on || !r.endsAt) {
          setClock(null);
          return;
        }
        const next = { endsAt: Date.parse(r.endsAt), used: Boolean(r.used) };
        setClock(next);
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {}
      })
      .catch((err) => console.warn("app gift clock failed", err));
  }, [auth.status, auth.isAdmin]);

  // The last known clock at once (no flash), then the server's (again after sign-in).
  useEffect(() => {
    if (!isStandalone() || !appGiftOn()) return;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as AppGiftClock | null;
      if (saved && typeof saved.endsAt === "number") setClock(saved);
    } catch {}
  }, []);
  useEffect(() => load(), [load]);

  // Notice the end without a reload (checked each minute; the visible countdown ticks itself).
  useEffect(() => {
    if (!clock) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [clock]);

  const running = Boolean(clock && !clock.used && clock.endsAt > now);
  return <AppGiftCtx.Provider value={{ clock, running, refresh: load }}>{children}</AppGiftCtx.Provider>;
}

// «47:59:10» until the end, ticking each second; nothing once it has passed.
export function Countdown({ until, className }: { until: number; className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, until - now);
  if (!left) return null;
  const h = Math.floor(left / 3600_000);
  const m = Math.floor((left % 3600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className={className ? `countdown ${className}` : "countdown"} dir="ltr">
      {h}:{pad(m)}:{pad(s)}
    </span>
  );
}
