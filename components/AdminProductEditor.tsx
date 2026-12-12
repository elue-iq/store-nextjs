"use client";

import { useState } from "react";
import { uploadData } from "aws-amplify/storage";
import outputs from "@/amplify_outputs.json";
import { ALLERGEN_WORD, type Allergen } from "@/lib/care";
import { isBaseProduct, newSlug, type Product } from "@/lib/products";
import { formatIQD } from "@/lib/site";

// The product editor of /admin «المنتجات»: names, price, photos (several, the first is the main
// one), description, nutrition-facts photo; for a new product also its line, ingredients and
// allergens. The slug (the product's id) is shown and never changes. Nothing here deletes data:
// a removed photo only leaves the product, and a product is hidden, never deleted.

export type EditorRow = {
  nameAr: string;
  nameEn: string;
  price: string;
  line: "truffle" | "chocolate";
  images: string[];
  description: string;
  nutritionImage: string;
  ingredients: string;
  allergens: Allergen[];
  comingSoon: boolean;
  sort: string;
};

// What gets saved (null = back to the value in lib/products.ts for a product from the code).
export type EditorSave = {
  slug: string;
  nameAr: string | null;
  nameEn: string | null;
  price: number | null;
  line: string | null;
  images: string[];
  description: string | null;
  nutritionImage: string | null;
  ingredients: string | null;
  allergens: string[];
  comingSoon: boolean | null;
  sort: number | null;
};

const ALL_ALLERGENS: Allergen[] = ["milk", "soy", "treenuts", "peanuts", "coconut", "gluten"];
const photosUrl = (outputs as { custom?: { photosUrl?: string } }).custom?.photosUrl ?? "";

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

export function rowFor(p: Product | null, saved?: { sort?: number | null; images?: (string | null)[] | null }): EditorRow {
  return {
    nameAr: p?.nameAr ?? "",
    nameEn: p?.nameEn ?? "",
    price: p ? String(p.price) : "",
    line: p?.line === "chocolate" ? "chocolate" : "truffle",
    images: (saved?.images ?? []).filter((x): x is string => Boolean(x)),
    description: p?.description ?? "",
    nutritionImage: p?.nutritionPhoto ?? "",
    ingredients: p?.ingredientsText ?? "",
    allergens: p?.custom ? p.allergens : [],
    comingSoon: Boolean(p?.comingSoon),
    sort: saved?.sort != null ? String(saved.sort) : "",
  };
}

export function ProductEditor({
  product,
  base,
  initial,
  takenSlugs,
  onSave,
  onCancel,
}: {
  product: Product | null; // null = a new product
  base: Product | null; // the product as in lib/products.ts (null for one added on /admin)
  initial: EditorRow;
  takenSlugs: string[];
  onSave: (s: EditorSave, isNew: boolean) => Promise<boolean>;
  onCancel: () => void;
}) {
  const isNew = product === null;
  const own = isNew || !isBaseProduct(product.slug); // added on /admin: everything is editable
  const [f, setF] = useState<EditorRow>(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const slug = isNew ? newSlug(f.nameEn || f.nameAr, takenSlugs) : product.slug;
  const set = <K extends keyof EditorRow>(k: K, v: EditorRow[K]) => setF((x) => ({ ...x, [k]: v }));
  const price = Number(f.price);
  const priceOk = Number.isInteger(price) && price >= 250;
  // A product from the code shows its own photo until photos are added here.
  const shownPhotos = f.images.length ? f.images : !own && base?.image ? [base.image] : [];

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
        else setF((x) => ({ ...x, images: [...(x.images.length || own || !base?.image ? x.images : [base.image]), url] }));
      } catch (err) {
        console.error("photo upload failed", err);
        setError(`تعذّر رفع ${file.name}. جرّب مرة ثانية.`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function move(i: number, d: -1 | 1) {
    const list = [...shownPhotos];
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    set("images", list);
  }

  async function save() {
    if (!f.nameAr.trim()) return setError("اكتب الاسم بالعربي.");
    if (!priceOk) return setError("اكتب السعر بالدينار (250 أو أكثر).");
    setBusy(true);
    setError("");
    const same = (a: string, b: string | undefined) => (a.trim() && a.trim() !== (b ?? "") ? a.trim() : null);
    const ok = await onSave(
      {
        slug,
        nameAr: own ? f.nameAr.trim() : same(f.nameAr, base?.nameAr),
        nameEn: own ? f.nameEn.trim() || null : same(f.nameEn, base?.nameEn),
        price: own || price !== base?.price ? price : null,
        line: own ? f.line : null,
        images: f.images,
        description: f.description.trim() || null,
        nutritionImage: f.nutritionImage || null,
        ingredients: own ? f.ingredients.trim() || null : null,
        allergens: own ? f.allergens : [],
        comingSoon: own ? f.comingSoon : f.comingSoon === Boolean(base?.comingSoon) ? null : f.comingSoon,
        sort: f.sort.trim() ? Number(f.sort) : null,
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

      <div className="product-editor__grid">
        <label>
          الاسم بالعربي
          <input value={f.nameAr} onChange={(e) => set("nameAr", e.target.value)} placeholder={base?.nameAr} />
        </label>
        <label>
          الاسم بالإنكليزي
          <input dir="ltr" value={f.nameEn} onChange={(e) => set("nameEn", e.target.value)} placeholder={base?.nameEn} />
        </label>
        <label className={f.price && !priceOk ? "has-error" : undefined}>
          السعر (دينار)
          <input inputMode="numeric" dir="ltr" value={f.price} onChange={(e) => set("price", e.target.value.replace(/[^\d]/g, ""))} />
          {priceOk && <small>{formatIQD(price)}</small>}
        </label>
        {own && (
          <label>
            القسم
            <select value={f.line} onChange={(e) => set("line", e.target.value as EditorRow["line"])}>
              <option value="truffle">ترافل</option>
              <option value="chocolate">شوكولاتة</option>
            </select>
          </label>
        )}
        <label>
          الترتيب بالمتجر (اختياري)
          <input inputMode="numeric" dir="ltr" value={f.sort} placeholder="—" onChange={(e) => set("sort", e.target.value.replace(/[^\d]/g, ""))} />
        </label>
      </div>
      {!isNew && <p className="hint">الطلبات القديمة تبقى بالاسم والسعر اللي انطلبت بيهم.</p>}

      <h3>الصور</h3>
      <p className="hint">الأولى هي الصورة الرئيسية. رتّبها بالأسهم.</p>
      <ul className="product-editor__photos">
        {shownPhotos.map((src, i) => (
          <li key={src}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" />
            {i === 0 && <span className="product-editor__main">الرئيسية</span>}
            <span className="product-editor__tools">
              <button type="button" onClick={() => move(i, 1)} disabled={i === shownPhotos.length - 1} aria-label="بعدها">
                ←
              </button>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="قبلها">
                →
              </button>
              <button type="button" onClick={() => set("images", shownPhotos.filter((x) => x !== src))} aria-label="شيل الصورة">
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

      <h3>الوصف</h3>
      <label className="product-editor__wide">
        <textarea rows={4} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder={base?.taste ?? "شنو طعمها وشنو يميّزها"} />
        <small>السطر الأول يظهر كوصف قصير.</small>
      </label>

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
          !own && (base?.nutrition || base?.chocLabel) && <small>هسه تظهر صورة الملصق المعتمد.</small>
        )}
        <label className="btn btn--quiet btn--small">
          {f.nutritionImage ? "بدّلها" : "رفع صورة"}
          <input type="file" accept="image/*" hidden disabled={uploading > 0} onChange={(e) => void addFiles(e.target.files, "nutrition").then(() => (e.target.value = ""))} />
        </label>
      </div>

      {own && (
        <>
          <h3>المكونات</h3>
          <label className="product-editor__wide">
            <textarea rows={3} value={f.ingredients} onChange={(e) => set("ingredients", e.target.value)} />
          </label>
          <h3>يحتوي على</h3>
          <p className="hint">مهم لتنبيهات الحساسية عند الزبائن.</p>
          <div className="product-editor__checks">
            {ALL_ALLERGENS.map((a) => (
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
        </>
      )}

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
