"use client";

import { useEffect, useState } from "react";
import { dataClient } from "@/lib/data";
import { parseJsonResult } from "@/lib/json-result";
import { shopLinks } from "@/lib/shop-links";
import { photosUrl, uploadPhoto } from "@/lib/photo-upload";
import { useToast } from "./Toast";

// /admin «العروض والإشعارات»:
// 1. a notification to every phone with ÉLUE's notifications on (signed in or not), one a day at
//    most per phone (customers function, pushAllSend);
// 2. the offer pop-up the app shows when it opens: one picture, a tap opens a page of the shop.
//    The newest active offer whose dates have started shows, once per phone. Offers are switched
//    off, never deleted.

export function AdminOffers() {
  return (
    <>
      <PushToAll />
      <Promos />
    </>
  );
}

// ---- 1. A notification to everyone ------------------------------------------------------

type Preview = { reachable: number; capped: number; willGet: number };
type Campaign = { id: string; title: string; body: string; tags?: (string | null)[] | null; sent?: number | null; failed?: number | null; opens?: number | null; createdAt: string };

function PushToAll() {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [state, setState] = useState<"idle" | "confirm" | "sending" | "sent" | "failed">("idle");
  const [result, setResult] = useState("");
  const [past, setPast] = useState<Campaign[]>([]);

  function load() {
    void dataClient.mutations
      .customerAdmin({ action: "pushAllPreview" })
      .then(({ data }) => setPreview(parseJsonResult<Preview>(data)))
      .catch(() => setPreview(null));
    void dataClient.mutations
      .customerAdmin({ action: "campaigns" })
      .then(({ data }) => setPast((parseJsonResult<{ campaigns?: Campaign[] }>(data)?.campaigns ?? []).slice(0, 8)))
      .catch(() => {});
  }
  useEffect(load, []);

  async function send() {
    if (state !== "confirm") return setState("confirm");
    setState("sending");
    try {
      const { data, errors } = await dataClient.mutations.customerAdmin({ action: "pushAllSend", title: title.trim(), body: body.trim(), url });
      if (errors?.length) throw new Error(errors[0].message);
      const r = parseJsonResult<Preview & { sent?: number; failed?: number }>(data);
      setResult(`وصل لـ ${r?.sent ?? 0} جهاز${r?.failed ? ` · ما وصل لـ ${r.failed}` : ""}${r?.capped ? ` · ${r.capped} وصلهم إشعار اليوم فتركناهم` : ""}`);
      setState("sent");
      setTitle("");
      setBody("");
      load();
    } catch (err) {
      console.error("push to all failed", err);
      setResult(String((err as Error).message).includes("no_push_key") ? "مفاتيح الإشعارات مو مضبوطة على هذا السيرفر." : "ما زبط الإرسال. جرّبوا مرة ثانية.");
      setState("failed");
    }
  }

  const ready = title.trim().length > 1 && body.trim().length > 1 && (preview?.willGet ?? 0) > 0;
  return (
    <section className="admin-section push-composer offers-block" aria-label="إشعار للكل">
      <h2>إشعار لكل المستخدمين</h2>
      <p className="hint">
        {preview
          ? `${preview.reachable} جهاز الإشعارات بيه شغالة · يوصل لـ ${preview.willGet}${preview.capped ? ` (${preview.capped} وصلهم إشعار اليوم، يوصلهم باچر)` : ""}`
          : "لحظة…"}
      </p>
      <label className="field">
        <span>العنوان</span>
        <input value={title} maxLength={60} onChange={(e) => (setTitle(e.target.value), setState("idle"))} placeholder="مثلاً: نكهة جديدة وصلت" />
      </label>
      <label className="field">
        <span>النص</span>
        <textarea value={body} maxLength={180} rows={3} onChange={(e) => (setBody(e.target.value), setState("idle"))} />
      </label>
      <label className="field">
        <span>يفتح على</span>
        <select value={url} onChange={(e) => setUrl(e.target.value)}>
          {shopLinks().map((l) => (
            <option key={l.url} value={l.url}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      {(state === "sent" || state === "failed") && <p className={state === "failed" ? "field-note" : "hint"}>{result}</p>}
      <div className="modon__actions">
        <button type="button" className="btn btn--small" disabled={!ready || state === "sending"} onClick={() => void send()}>
          {state === "sending" ? "يرسل…" : state === "confirm" ? `متأكدين؟ إرسال لـ ${preview?.willGet ?? 0}` : `إرسال لـ ${preview?.willGet ?? 0}`}
        </button>
        {state === "confirm" && (
          <button type="button" className="btn btn--quiet btn--small" onClick={() => setState("idle")}>
            إلغاء
          </button>
        )}
      </div>

      {past.length > 0 && (
        <>
          <h3>آخر الإشعارات</h3>
          <ul className="offers-past">
            {past.map((c) => (
              <li key={c.id}>
                <strong>{c.title}</strong>
                <span>{c.body}</span>
                <small>
                  {new Date(c.createdAt).toLocaleDateString("ar-IQ", { day: "numeric", month: "long" })} ·{" "}
                  {(c.tags ?? []).includes("all") ? "للكل" : "لمجموعة"} · وصل {c.sent ?? 0} · فتحوه {c.opens ?? 0}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// ---- 2. The offer pop-up in the app -----------------------------------------------------

type Promo = { id: string; title: string; image: string; link?: string | null; active: boolean; startsAt?: string | null; endsAt?: string | null; createdAt: string };
type Draft = { id: string | null; title: string; image: string; link: string; active: boolean; startsAt: string; endsAt: string };

const EMPTY: Draft = { id: null, title: "", image: "", link: "/", active: true, startsAt: "", endsAt: "" };
// <input type="datetime-local"> works in local time: «2026-12-20T18:00».
const toLocal = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);
const linkLabel = (url?: string | null) => shopLinks().find((l) => l.url === url)?.label ?? url ?? "—";

function status(p: Promo, now = Date.now()): string {
  if (!p.active) return "متوقف";
  if (p.startsAt && Date.parse(p.startsAt) > now) return "يبدأ لاحقاً";
  if (p.endsAt && Date.parse(p.endsAt) <= now) return "انتهى";
  return "شغّال";
}

function Promos() {
  const toast = useToast();
  const [list, setList] = useState<Promo[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  function load() {
    void dataClient.models.Promo.list({ limit: 200 })
      .then(({ data }) => setList([...(data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as Promo[]))
      .catch(() => setList([]));
  }
  useEffect(load, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  async function addImage(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!photosUrl) return setError("رفع الصور يشتغل بعد ما تنشر هاي النسخة.");
    setError("");
    setUploading(true);
    try {
      set("image", await uploadPhoto(file, "promos", 1400));
    } catch (err) {
      console.error("promo upload failed", err);
      setError("تعذّر رفع الصورة. جرّبوا مرة ثانية.");
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (!draft) return;
    if (!draft.title.trim()) return setError("اكتبوا اسم للعرض (للفريق بس).");
    if (!draft.image) return setError("ارفعوا صورة العرض.");
    if (draft.startsAt && draft.endsAt && draft.endsAt <= draft.startsAt) return setError("تاريخ النهاية لازم بعد البداية.");
    setBusy(true);
    setError("");
    const fields = {
      title: draft.title.trim(),
      image: draft.image,
      link: draft.link || "/",
      active: draft.active,
      startsAt: fromLocal(draft.startsAt),
      endsAt: fromLocal(draft.endsAt),
    };
    const res = draft.id ? await dataClient.models.Promo.update({ id: draft.id, ...fields }) : await dataClient.models.Promo.create(fields);
    setBusy(false);
    if (!res.data || res.errors?.length) {
      console.error("promo save failed", res.errors);
      return setError("ما انحفظ. تأكدوا من الإنترنت وجرّبوا مرة ثانية.");
    }
    toast({ id: "promo", message: `${fields.title}: انحفظ` });
    setDraft(null);
    load();
  }

  async function toggle(p: Promo) {
    const res = await dataClient.models.Promo.update({ id: p.id, active: !p.active });
    if (!res.data) return toast({ id: "promo", tone: "attention", message: "ما انحفظ. جرّبوا مرة ثانية." });
    load();
  }

  const live = (list ?? []).filter((p) => status(p) === "شغّال");
  return (
    <section className="admin-section offers-block" aria-label="نافذة العرض بالتطبيق">
      <div className="products-head">
        <h2>نافذة العرض بالتطبيق</h2>
        <button type="button" className="btn btn--small" onClick={() => (setDraft(EMPTY), setError(""))} disabled={draft?.id === null}>
          + عرض جديد
        </button>
      </div>
      <p className="hint">
        صورة وحدة تطلع للزبون أول ما يفتح التطبيق، مرة وحدة بكل جهاز. يضغط عليها تفتح الصفحة اللي تختارونها. إذا اكو أكثر من عرض شغّال، يطلع الأحدث.
        {live.length > 1 ? ` هسه ${live.length} شغّالة: يطلع «${live[0].title}».` : ""}
      </p>

      {draft && (
        <div className="product-editor">
          <div className="product-editor__grid">
            <label>
              اسم العرض (للفريق)
              <input value={draft.title} onChange={(e) => set("title", e.target.value)} placeholder="مثلاً: عرض رأس السنة" />
            </label>
            <label>
              يفتح على
              <select value={draft.link} onChange={(e) => set("link", e.target.value)}>
                {shopLinks().map((l) => (
                  <option key={l.url} value={l.url}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              يبدأ (اختياري)
              <input type="datetime-local" value={draft.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
            </label>
            <label>
              ينتهي (اختياري)
              <input type="datetime-local" value={draft.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
            </label>
          </div>
          <h3>الصورة</h3>
          <p className="hint">عمودية أحسن (مثلاً 1080×1350). الكلام يكون داخل الصورة نفسها.</p>
          <div className="product-editor__nutrition">
            {draft.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={draft.image} alt="" />
            ) : (
              <small>ما اكو صورة بعد.</small>
            )}
            <label className="btn btn--quiet btn--small">
              {uploading ? "جارٍ الرفع…" : draft.image ? "بدّلوها" : "رفع صورة"}
              <input type="file" accept="image/*" hidden disabled={uploading} onChange={(e) => void addImage(e.target.files).then(() => (e.target.value = ""))} />
            </label>
          </div>
          <label className="product-editor__check">
            <input type="checkbox" checked={draft.active} onChange={(e) => set("active", e.target.checked)} />
            شغّال
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="product-editor__actions">
            <button type="button" className="btn" disabled={busy || uploading} onClick={() => void save()}>
              {busy ? "جارٍ الحفظ…" : "حفظ"}
            </button>
            <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => setDraft(null)}>
              إلغاء
            </button>
          </div>
        </div>
      )}

      {list === null ? (
        <p className="panel-loading">جارٍ التحميل…</p>
      ) : list.length === 0 ? (
        <p className="hint">ما اكو عروض بعد.</p>
      ) : (
        <ul className="offers-list">
          {list.map((p) => (
            <li key={p.id} className={status(p) === "شغّال" ? "is-live" : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image} alt="" />
              <span className="offers-list__text">
                <strong>{p.title}</strong>
                <small>
                  {status(p)} · يفتح: {linkLabel(p.link)}
                  {p.endsAt ? ` · لحد ${new Date(p.endsAt).toLocaleDateString("ar-IQ", { day: "numeric", month: "long" })}` : ""}
                </small>
              </span>
              <span className="offers-list__tools">
                <button type="button" className="btn btn--quiet btn--small" onClick={() => void toggle(p)}>
                  {p.active ? "إيقاف" : "تشغيل"}
                </button>
                <button
                  type="button"
                  className="btn btn--quiet btn--small"
                  onClick={() => (
                    setDraft({ id: p.id, title: p.title, image: p.image, link: p.link ?? "/", active: p.active, startsAt: toLocal(p.startsAt), endsAt: toLocal(p.endsAt) }),
                    setError("")
                  )}
                >
                  تعديل
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
