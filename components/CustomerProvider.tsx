"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Hub } from "aws-amplify/utils";
import { useAuth } from "./AuthProvider";
import { dataClient } from "@/lib/data";
import { parseJsonResult } from "@/lib/json-result";
import { captureAttribution, readAttribution } from "@/lib/attribution";
import { sourceOf } from "@/lib/customers";
import { cleanCare, type Care } from "@/lib/care";
import { isStandalone } from "@/lib/app-push";
import { noteVisit, setTrackSignedIn, setTrackTeam, track, visitorId } from "@/lib/track";

// Knowing the customer (amplify/functions/customers): when they sign in (and when the app
// opens), «this is me» links this browser's activity to them and brings back their care answers
// (allergies, diabetes), which the shop uses to warn them about products. Also records page
// views, visits, the installed app opening and notification opens.

type CustomerContext = {
  care: Care | null; // null: signed out or not loaded yet
  careReady: boolean;
  saveCare: (allergies: string[], diabetes: boolean) => Promise<void>;
};

const Ctx = createContext<CustomerContext>({ care: null, careReady: false, saveCare: async () => {} });
export const useCustomer = () => useContext(Ctx);

const HELLO_KEY = "elue.hello";
const CARE_KEY = (phone: string) => `elue.care.${phone}`;
const HELLO_EVERY = 6 * 3600_000;

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {}
}

const toCare = (raw: { allergies?: string[]; diabetes?: boolean; answeredAt?: string | null } | null | undefined): Care => ({
  ...cleanCare(raw ?? {}),
  answeredAt: raw?.answeredAt ?? null,
});

export function CustomerProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const pathname = usePathname();
  const [care, setCare] = useState<Care | null>(null);
  const [careReady, setCareReady] = useState(false);
  const fresh = useRef(false);
  const said = useRef("");

  // A real sign-in (the WhatsApp code accepted), not a returning visit.
  useEffect(() => Hub.listen("auth", ({ payload }) => {
    if (payload.event === "signedIn") fresh.current = true;
  }), []);

  useEffect(() => {
    setTrackSignedIn(auth.status === "signedIn");
    setTrackTeam(auth.status === "signedIn" && auth.isAdmin);
  }, [auth.status, auth.isAdmin]);

  // Once per page load: the installed app opening, a notification opened (?n=<campaign>).
  useEffect(() => {
    try {
      if (isStandalone() && !sessionStorage.getItem("elue.appOpen")) {
        sessionStorage.setItem("elue.appOpen", "1");
        track("app_open");
      }
      const url = new URL(window.location.href);
      const n = url.searchParams.get("n");
      if (n && /^[0-9a-f-]{36}$/.test(n)) {
        track("push_open", { data: n, path: url.pathname });
        url.searchParams.delete("n");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
    } catch {}
  }, []);

  // Every page: a page view, and a new visit after 30 minutes away (with where they came from).
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || pathname.startsWith("/courier")) return;
    const a = captureAttribution();
    noteVisit(sourceOf(a), a?.landing ?? pathname);
    track("page", { path: pathname });
  }, [pathname]);

  // Signed in: «this is me» (every sign-in, otherwise at most every 6 hours).
  useEffect(() => {
    if (auth.status !== "signedIn") {
      if (auth.status === "signedOut") {
        setCare(null);
        setCareReady(false);
      }
      return;
    }
    if (auth.isAdmin) {
      setCareReady(false);
      return;
    }
    const phone = auth.phone;
    const cached = readJson<Care>(CARE_KEY(phone));
    if (cached) {
      setCare(toCare(cached));
      setCareReady(true);
    }
    const last = readJson<{ phone: string; at: number }>(HELLO_KEY);
    const isFresh = fresh.current;
    if (!isFresh && cached && last?.phone === phone && Date.now() - last.at < HELLO_EVERY) return;
    if (said.current === `${phone}:${isFresh}`) return;
    said.current = `${phone}:${isFresh}`;
    fresh.current = false;
    if (typeof dataClient.mutations.customerHello !== "function") return;
    void Promise.resolve()
      .then(() => dataClient.mutations.customerHello({
        visitor: visitorId(),
        attribution: JSON.stringify(readAttribution() ?? {}),
        installed: isStandalone(),
        fresh: isFresh,
      }))
      .then(({ data, errors }) => {
        if (errors?.length) throw new Error(errors[0].message);
        const r = parseJsonResult<{ ok?: boolean; care?: Care }>(data);
        if (!r?.ok) return;
        const next = toCare(r.care);
        setCare(next);
        setCareReady(true);
        writeJson(CARE_KEY(phone), next);
        writeJson(HELLO_KEY, { phone, at: Date.now() });
      })
      .catch((err) => console.warn("customer hello failed", err));
  }, [auth.status, auth.phone, auth.isAdmin]);

  const saveCare = useCallback(
    async (allergies: string[], diabetes: boolean) => {
      const { data, errors } = await dataClient.mutations.customerCare({ allergies, diabetes });
      if (errors?.length) throw new Error(errors[0].message);
      const r = parseJsonResult<{ ok?: boolean; care?: Care }>(data);
      if (!r?.ok) throw new Error("save_failed");
      const next = toCare(r.care);
      setCare(next);
      setCareReady(true);
      if (auth.phone) writeJson(CARE_KEY(auth.phone), next);
      track("care_saved"); // the answers themselves stay only in the customer's record
    },
    [auth.phone],
  );

  return <Ctx.Provider value={{ care, careReady, saveCare }}>{children}</Ctx.Provider>;
}
