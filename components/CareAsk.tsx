"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { useCustomer } from "./CustomerProvider";
import { CARE_KEYS, CARE_LABEL, type Care, type CareKey } from "@/lib/care";

// The care chips: tap what applies (allergies, diabetes). Used by the one-time question after
// sign-in and by «حسابي».
export function CareChips({ value, onChange, disabled }: { value: CareKey[]; onChange: (v: CareKey[]) => void; disabled?: boolean }) {
  return (
    <div className="care-chips" role="group" aria-label="الحساسية والسكري">
      {CARE_KEYS.map((k) => {
        const on = value.includes(k);
        return (
          <button
            key={k}
            type="button"
            className={on ? "care-chip care-chip--on" : "care-chip"}
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((x) => x !== k) : [...value, k])}
          >
            {CARE_LABEL[k]}
          </button>
        );
      })}
    </div>
  );
}

export const careKeysOf = (c: Care | null): CareKey[] => (c ? [...c.allergies, ...(c.diabetes ? (["diabetes"] as CareKey[]) : [])] : []);

export function splitCare(keys: CareKey[]): { allergies: string[]; diabetes: boolean } {
  return { allergies: keys.filter((k) => k !== "diabetes"), diabetes: keys.includes("diabetes") };
}

const SNOOZE_KEY = "elue.careAsk.snoozed";
const QUIET = ["/admin", "/courier", "/order", "/review", "/links", "/app"];

// Once, after a customer signs in: «عندكم حساسية أو سكري؟». One tap and done; «ماكو» is an
// answer too. «مو هسه» asks again in 3 days. Never on top of another sheet.
export function CareAsk() {
  const auth = useAuth();
  const { care, careReady, saveCare } = useCustomer();
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<CareKey[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const wanted =
    auth.status === "signedIn" && !auth.isAdmin && careReady && care !== null && !care.answeredAt && !QUIET.some((p) => pathname.startsWith(p));

  useEffect(() => {
    if (!wanted) {
      setOpen(false);
      return;
    }
    try {
      const snoozed = Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
      if (Date.now() - snoozed < 3 * 86_400_000) return;
    } catch {}
    // Wait for any other sheet (app offer, notifications) to close first.
    const check = () => {
      if (document.querySelector(".app-welcome:not(.care-ask)")) return false;
      setOpen(true);
      return true;
    };
    let timer: ReturnType<typeof setInterval> | null = null;
    const first = setTimeout(() => {
      if (!check()) timer = setInterval(() => check() && timer && clearInterval(timer), 2000);
    }, 1500);
    return () => {
      clearTimeout(first);
      if (timer) clearInterval(timer);
    };
  }, [wanted]);

  if (!open) return null;

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      const { allergies, diabetes } = splitCare(picked);
      await saveCare(allergies, diabetes);
      setOpen(false);
    } catch (err) {
      console.error("saving care failed", err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function later() {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {}
    setOpen(false);
  }

  return (
    <div className="app-welcome care-ask" role="dialog" aria-modal="true" aria-labelledby="care-ask-title">
      <div className="app-welcome__sheet">
        <h2 id="care-ask-title">عندكم حساسية أو سكري؟</h2>
        <p>حتى ننبهكم إذا أي منتج ما يناسبكم.</p>
        <CareChips value={picked} onChange={setPicked} disabled={busy} />
        {failed && <p className="app-welcome__note">ما زبطت. جرّبوا مرة ثانية.</p>}
        <div className="app-welcome__actions">
          <button type="button" className="btn btn--full" onClick={() => void save()} disabled={busy}>
            {busy ? "لحظة…" : picked.length ? "حفظ" : "ماكو شي"}
          </button>
          <button type="button" className="link-button app-welcome__later" onClick={later} disabled={busy}>
            مو هسه
          </button>
        </div>
      </div>
    </div>
  );
}

// «حسابي ← معلوماتي»: change or clear the answers at any time.
export function CareSettings() {
  const { care, careReady, saveCare } = useCustomer();
  const [picked, setPicked] = useState<CareKey[] | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  if (!careReady || !care) return null;
  const current = careKeysOf(care);
  const value = picked ?? current;
  const changed = [...value].sort().join() !== [...current].sort().join();

  async function save() {
    setState("busy");
    try {
      const { allergies, diabetes } = splitCare(value);
      await saveCare(allergies, diabetes);
      setPicked(null);
      setState("saved");
    } catch (err) {
      console.error("saving care failed", err);
      setState("failed");
    }
  }

  return (
    <section className="panel-form panel-form--wide care-settings" aria-labelledby="care-settings-title">
      <h2 id="care-settings-title">الحساسية والسكري</h2>
      <p className="hint">ننبهكم على أي منتج ما يناسبكم. محد يشوفها غيركم وغير فريق ÉLUE.</p>
      <CareChips value={value} onChange={(v) => { setPicked(v); setState("idle"); }} disabled={state === "busy"} />
      {state === "failed" && <p className="field-note" role="alert">ما زبطت. جرّبوا مرة ثانية.</p>}
      <button type="button" className="btn btn--full" disabled={!changed || state === "busy"} onClick={() => void save()}>
        {state === "busy" ? "لحظة…" : state === "saved" && !changed ? "انحفظت" : "حفظ"}
      </button>
    </section>
  );
}
