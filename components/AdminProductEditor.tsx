"use client";

import { useState } from "react";
import { uploadData } from "aws-amplify/storage";
import outputs from "@/amplify_outputs.json";
import { ALLERGEN_WORD, type Allergen } from "@/lib/care";
import { ALLERGENS, cleanKcal, kcalShort, kcalUnitAr, newSlug, productFromRow, type CatalogRow, type KcalPer } from "@/lib/products";
import { formatIQD } from "@/lib/site";

// The product editor of /admin «المنتجات». Everything the website and the app show about a product
// is here and nowhere else: what is saved is exactly what customers see, within about 30 seconds,
// without a new release. The slug (the product's id) is shown and never changes. Nothing here
// deletes data: a removed photo only leaves the product, and a product is hidden, never deleted.

export type EditorRow = {
  nameAr: string;
  nameEn: string;
  price: string;
  line: "truffle" | "chocolate";
  sort: string;
  images: string[];
  description: string;
  points: string; // one per line
  kcal: string;
  kcalPer: KcalPer;
  carbs: string;
  sugars: string;
  size: string;
  nutritionImage: string;
  ingredients: string;
  allergens: Allergen[];
  color: string;
  comingSoon: boolean;
};

// What gets saved: every field, as typed (empty = not set, so not shown).
export type EditorSave = {
  slug: string;
  nameAr: string;
  nameEn: string | null;
  price: number;
  line: string;
  sort: number | null;
  images: string[];
  description: string | null;
  points: string[];
  kcal: string | null;
  kcalPer: string;
  carbs: number | null;
  sugars: number | null;
  size: string | null;
  nutritionImage: string | null;
  ingredients: string | null;
  allergens: string[];
  color: string | null;
  comingSoon: boolean;
};

const photosUrl = (outputs as { custom?: { photosUrl?: string } }).custom?.photosUrl ?? "";
const KCAL_PER: { value: KcalPer; label: string }[] = [
  { value: "piece", label: "للحبة (معدل)" },
  { value: "10g", label: "لكل 10 غ" },
  { value: "100g", label: "لكل 100 غ" },
];

// Phone photos are large: sent at most 1600 px wide/high as JPEG (on white, for labels with
// a transparent background).
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("encode"))), "image/jpeg", 0.86));
}

async function upload(file: File, slug: string): Promise<string> {
  const blob = await shrink(file);
  const path = `products/${slug}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  await uploadData({ path, data: blob, options: { contentType: "image/jpeg" } }).result;
  return `${photosUrl}/${path}`;
}

const strs = (v: (string | null)[] | null | undefined) => (v ?? []).filter((x): x is string => Boolean(x));
const num = (v: number | null | undefined) => (v == null ? "" : String(v));

// The editor's fields from the product's row (null = a new product).
export function rowFor(r: CatalogRow | null): EditorRow {
  return {
    nameAr: r?.nameAr ?? "",
    nameEn: r?.nameEn ?? "",
    price: r?.price ? String(r.price) : "",
    line: r?.line === "chocolate" ? "chocolate" : "truffle",
    sort: num(r?.sort),
    images: strs(r?.images),
    description: r?.description ?? "",
    points: strs(r?.points).join("\n"),
    kcal: r?.kcal ?? "",
    kcalPer: r?.kcalPer === "10g" || r?.kcalPer === "100g" ? r.kcalPer : "piece",
    carbs: num(r?.carbs),
    sugars: num(r?.sugars),
    size: r?.size ?? "",
    nutritionImage: r?.nutritionImage ?? "",
    ingredients: r?.ingredients ?? "",
    allergens: strs(r?.allergens).filter((a): a is Allergen => (ALLERGENS as string[]).includes(a)),
    color: r?.color ?? "",
    comingSoon: Boolean(r?.comingSoon),
  };
}

// «5.2» or «5,2» → 5.2; "" → null; anything else → NaN (refused).
function grams(v: string): number | null {
  const t = v.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function ProductEditor({
  slug: existingSlug,
  initial,
  takenSlugs,
  onSave,
  onCancel,
}: {
  slug: string | null; // null = a new product
  initial: EditorRow;
  takenSlugs: string[];
  onSave: (s: EditorSave, isNew: boolean) => Promise<boolean>;
  onCancel: () => void;
}) {
  const isNew = existingSlug === null;
  const [f, setF] = useState<EditorRow>(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const slug = existingSlug ?? newSlug(f.nameEn || f.nameAr, takenSlugs);
  const set = <K extends keyof EditorRow>(k: K, v: EditorRow[K]) => setF((x) => ({ ...x, [k]: v }));
  const price = Number(f.price);
  const priceOk = Number.isInteger(price) && price >= 250;
  const kcal = cleanKcal(f.kcal);
  const kcalOk = !f.kcal.trim() || kcal !== null;
  const carbs = grams(f.carbs);
  const sugars = grams(f.sugars);
  const color = f.color.trim();
  const colorOk = !color || /^#[0-9a-f]{6}$/i.test(color);
  // How the calories will look on the shop.
  const preview = kcal ? productFromRow({ slug, kcal, kcalPer: f.kcalPer }, true) : null;

  async function addFiles(files: FileList | null, to: "images" | "nutrition") {
    if (!files?.length) return;
    if (!photosUrl) return setError("رفع الصور يشتغل بعد ما تنشر هاي النسخة (الخادم ما عنده مكان الصور بعد).");
    setError("");
    const list = to === "nutrition" ? [files[0]] : [...files].slice(0, 12);
    setUploading((n) => n + list.length);
    for (const file of list) {
      try {
        const url = await upload(file, slug);
        if (to === "nutrition") set("nutritionImage", url);
        else setF((x) => ({ ...x, images: [...x.images, url] }));
      } catch (err) {
        console.error("photo upload failed", err);
        setError(`تعذّر رفع ${file.name}. جرّب مرة ثانية.`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function move(i: number, d: -1 | 1) {
    const list = [...f.images];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set("images", list);
  }

  async function save() {
    if (!f.nameAr.trim()) return setError("اكتب الاسم بالعربي.");
    if (!priceOk) return setError("اكتب السعر بالدينار (250 أو أكثر).");
    if (!kcalOk) return setError("السعرات: رقم مثل 38، أو مدى مثل 28-45.");
    if (Number.isNaN(carbs) || Number.isNaN(sugars)) return setError("الكاربوهيدرات والسكريات: أرقام بالغرام، مثل 5.2.");
    if (!colorOk) return setError("اللون مثل ‎#8A5A4A‎، أو خلّيه فارغ.");
    setBusy(true);
    setError("");
    const t = (v: string) => v.trim() || null;
    const ok = await onSave(
      {
        slug,
        nameAr: f.nameAr.trim(),
        nameEn: t(f.nameEn),
        price,
        line: f.line,
        sort: f.sort.trim() ? Number(f.sort) : null,
        images: f.images,
        description: t(f.description),
        points: f.points.split("\n").map((x) => x.replace(/^[\s•\-–·]+/, "").trim()).filter(Boolean),
        kcal,
        kcalPer: f.kcalPer,
        carbs,
        sugars,
        size: t(f.size),
        nutritionImage: t(f.nutritionImage),
        ingredients: t(f.ingredients),
        allergens: f.allergens,
        color: color || null,
        comingSoon: f.comingSoon,
      },
      isNew,
    );
    setBusy(false);
    if (!ok) setError("ما انحفظ. تأكد من الإنترنت وجرّب مرة ثانية.");
  }

  return (
    <div className="product-editor">
      <p className="product-editor__id">
        رمز المنتج (ثابت، ما يتغيّر أبداً): <code dir="ltr">{slug || "—"}</code>
        {isNew && <small> يتكوّن من الاسم الإنكليزي.</small>}
      </p>
      <p className="hint">كل اللي هنا هو بالضبط اللي يشوفه الزبون بالموقع والتطبيق، والحقل الفارغ ما يظهر.</p>

      <div className="product-editor__grid">
        <label>
          الاسم بالعربي
          <input value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} />
        </label>
        <label>
          الاسم بالإنكليزي
          <input dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} />
        </label>
        <label className={f.price && !priceOk ? "has-error" : undefined}>
          السعر (دينار)
          <input inputMode="numeric" dir="ltr" value={f.price} onChange={(e) => set("price", e.target.value.replace(/[^\d]/g, ""))} />
          {priceOk && <small>{formatIQD(price)}</small>}
        </label>
        <label>
          القسم
          <select value={f.line} onChange={(e) => set("line", e.target.value as EditorRow["line"])}>
            <option value="truffle">ترافل</option>
            <option value="chocolate">شوكولاتة</option>
          </select>
        </label>
        <label>
          الترتيب بالمتجر
          <input inputMode="numeric" dir="ltr" value={f.sort} placeholder="—" onChange={(e) => set("sort", e.target.value.replace(/[^\d]/g, ""))} />
          <small>الأصغر أول.</small>
        </label>
        <label>
          الحجم أو الوزن (اختياري)
          <input value={f.size} placeholder="مثلاً: العبوة ≈ 92 غ" onChange={(e) => set("size", e.target.value)} />
        </label>
      </div>
      {!isNew && <p className="hint">الطلبات القديمة تبقى بالاسم والسعر اللي انطلبت بيهم.</p>}

      <h3>الصور</h3>
      <p className="hint">الأولى هي الصورة الرئيسية. رتّبها بالأسهم.</p>
      <ul className="product-editor__photos">
        {f.images.map((src, i) => (
          <li key={src}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" />
            {i === 0 && <span className="product-editor__main">الرئيسية</span>}
            <span className="product-editor__tools">
              <button type="button" onClick={() => move(i, 1)} disabled={i === f.images.length - 1} aria-label="بعدها">
                ←
              </button>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="قبلها">
                →
              </button>
              <button type="button" onClick={() => set("images", f.images.filter((x) => x !== src))} aria-label="شيل الصورة">
                ✕
              </button>
            </span>
          </li>
        ))}
        <li className="product-editor__add">
          <label>
            {uploading ? "جارٍ الرفع…" : "+ إضافة صور"}
            <input type="file" accept="image/*" multiple hidden disabled={uploading > 0} onChange={(e) => void addFiles(e.target.files, "images").then(() => (e.target.value = ""))} />
          </label>
        </li>
      </ul>
      <label className={colorOk ? undefined : "has-error"} style={{ marginTop: 10, maxWidth: 260 }}>
        لون البطاقة لما ما اكو صورة (اختياري)
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="color" value={colorOk && color ? color : "#8a5a4a"} onChange={(e) => set("color", e.target.value)} aria-label="اختيار اللون" />
          <input dir="ltr" value={f.color} placeholder="#8A5A4A" onChange={(e) => set("color", e.target.value)} />
        </span>
      </label>

      <h3>الوصف</h3>
      <label className="product-editor__wide">
        <textarea rows={4} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="شنو طعمها وشنو يميّزها" />
        <small>السطر الأول يظهر كوصف قصير، وكل سطر فقرة.</small>
      </label>
      <h3>النقاط</h3>
      <label className="product-editor__wide">
        <textarea rows={4} value={f.points} onChange={(e) => set("points", e.target.value)} placeholder={"بلا سكر مضاف\nبلا مواد حافظة"} />
        <small>كل سطر نقطة، تظهر تحت الوصف.</small>
      </label>

      <h3>السعرات</h3>
      <div className="product-editor__grid">
        <label className={kcalOk ? undefined : "has-error"}>
          السعرات (kcal)
          <input dir="ltr" value={f.kcal} placeholder="38 أو 28-45" onChange={(e) => set("kcal", e.target.value)} />
          <small>فارغ = ما تنحسب بعد، وما يظهر رقم.</small>
        </label>
        <label>
          السعرات لـ
          <select value={f.kcalPer} onChange={(e) => set("kcalPer", e.target.value as KcalPer)}>
            {KCAL_PER.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className={Number.isNaN(carbs) ? "has-error" : undefined}>
          كاربوهيدرات (غ)
          <input inputMode="decimal" dir="ltr" value={f.carbs} placeholder="—" onChange={(e) => set("carbs", e.target.value)} />
        </label>
        <label className={Number.isNaN(sugars) ? "has-error" : undefined}>
          سكريات (غ)
          <input inputMode="decimal" dir="ltr" value={f.sugars} placeholder="—" onChange={(e) => set("sugars", e.target.value)} />
        </label>
      </div>
      <p className="hint">
        {preview ? (
          <>
            يظهر: <strong dir="ltr">{preview.kcal} kcal{kcalShort(preview)}</strong> · {kcalUnitAr(preview)}.{" "}
          </>
        ) : null}
        الكاربوهيدرات والسكريات لنفس الكمية، وتظهر للزبائن اللي عندهم سكري.
      </p>

      <h3>صورة القيم الغذائية</h3>
      <div className="product-editor__nutrition">
        {f.nutritionImage ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.nutritionImage} alt="" />
            <button type="button" className="btn btn--quiet btn--small" onClick={() => set("nutritionImage", "")}>
              شيلها
            </button>
          </>
        ) : (
          <small>ما اكو صورة: قسم القيم الغذائية ما يظهر.</small>
        )}
        <label className="btn btn--quiet btn--small">
          {f.nutritionImage ? "بدّلها" : "رفع صورة"}
          <input type="file" accept="image/*" hidden disabled={uploading > 0} onChange={(e) => void addFiles(e.target.files, "nutrition").then(() => (e.target.value = ""))} />
        </label>
      </div>

      <h3>المكونات</h3>
      <label className="product-editor__wide">
        <textarea rows={3} value={f.ingredients} onChange={(e) => set("ingredients", e.target.value)} placeholder="حمص، شوكولاتة داكنة، …" />
        <small>افصل بينها بفارزة «،».</small>
      </label>
      <h3>يحتوي على</h3>
      <p className="hint">مهم لتنبيهات الحساسية عند الزبائن.</p>
      <div className="product-editor__checks">
        {ALLERGENS.map((a) => (
          <label key={a}>
            <input
              type="checkbox"
              checked={f.allergens.includes(a)}
              onChange={(e) => set("allergens", e.target.checked ? [...f.allergens, a] : f.allergens.filter((x) => x !== a))}
            />
            {ALLERGEN_WORD[a]}
          </label>
        ))}
      </div>

      <label className="product-editor__check">
        <input type="checkbox" checked={f.comingSoon} onChange={(e) => set("comingSoon", e.target.checked)} />
        «قريباً»: يظهر بس ما ينطلب
      </label>

      {error && <p className="form-error">{error}</p>}
      <div className="product-editor__actions">
        <button type="button" className="btn" disabled={busy || uploading > 0} onClick={() => void save()}>
          {busy ? "جارٍ الحفظ…" : isNew ? "أضف المنتج (مخفي لحد ما تظهره)" : "حفظ"}
        </button>
        <button type="button" className="btn btn--quiet" disabled={busy} onClick={onCancel}>
          إلغاء
        </button>
      </div>
    </div>
  );
}
