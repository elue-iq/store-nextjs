"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "./AuthProvider";
import { useToast } from "./Toast";
import { dataClient } from "@/lib/data";

// «حسابي ← حذف الحساب»: the customer deletes their account themselves. Required by the App Store
// (guideline 5.1.1(v)) and Google Play. The server deletes their record, activity, care answers,
// saved address, notification phones and the login (customers/deleteMyAccount). Orders stay.
export function DeleteAccount() {
  const auth = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function remove() {
    setState("busy");
    try {
      const fn = (dataClient.mutations as Record<string, unknown>).deleteMyAccount as
        | ((args: Record<string, never>, opts: { authMode: "userPool" }) => Promise<{ data?: unknown; errors?: unknown[] }>)
        | undefined;
      if (typeof fn !== "function") throw new Error("not_available");
      const res = await fn({}, { authMode: "userPool" });
      if (res.errors?.length) throw new Error("failed");
      await auth.signOut().catch(() => undefined); // the login is already gone on the server
      toast({ id: "login", message: "انحذف حسابكم." });
      router.push("/");
    } catch (err) {
      console.error("deleteMyAccount failed", err);
      setState("failed");
    }
  }

  return (
    <>
      <button type="button" className="link-button delete-account__open" onClick={() => setOpen(true)}>
        حذف الحساب
      </button>
      {open && (
        <div className="app-welcome" role="dialog" aria-modal="true" aria-labelledby="delete-account-title">
          <div className="app-welcome__sheet">
            <h2 id="delete-account-title">تحذفون حسابكم؟</h2>
            <p>تنمسح معلوماتكم وعنوانكم وإشعاراتكم ونقاطكم. طلباتكم السابقة تبقى بسجل الحسابات.</p>
            {state === "failed" && <p className="app-welcome__note">ما زبطت. جرّبوا مرة ثانية.</p>}
            <div className="app-welcome__actions">
              <button type="button" className="btn btn--full delete-account__confirm" onClick={() => void remove()} disabled={state === "busy"}>
                {state === "busy" ? "لحظة…" : "احذفوا حسابي"}
              </button>
              <button type="button" className="link-button app-welcome__later" onClick={() => setOpen(false)} disabled={state === "busy"}>
                رجوع
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
