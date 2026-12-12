"use client";

import { useEffect, useState } from "react";
import { baseProduct, getProduct, isBaseProduct, products, type Product } from "@/lib/products";
import { ProductEditor, rowFor, type EditorSave } from "./AdminProductEditor";
import { dataClient } from "@/lib/data";
import { useToast } from "./Toast";
import { useStock } from "./StockProvider";
import { formatIQD } from "@/lib/site";
import { cleanUnitPrice } from "@/lib/wholesale";
import { cleanDiscount } from "@/lib/product-settings";
import { loadWholesalePrice, saveWholesalePrice } from "@/lib/wholesale-admin";

// The «المنتجات» screen of /admin, per flavor: in stock or sold out, shown in the shop or
// hidden (kept in the system), and a discount in dinars off each jar (shown to customers).
// The shop reads this straight away; placeOrder checks and prices every order with it.
type Setting = { available: boolean; hidden: boolean; discount: number };
type Row = { slug: string; sort?: number | null; images?: (string | null)[] | null };

export function AdminStock() {
  const toast = useToast();
  const stock = useStock();
  const [settings, setSettings] = useState<Record<string, Setting> | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [discountText, setDiscountText] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [editing, setEditing] = useState<string | null>(null); // a slug, or "new"

  function load() {
    return dataClient.models.ProductSetting.list({ limit: 200 })
      .then(({ data, errors }) => {
        if (errors?.length) throw new Error(errors[0].message);
        const map: Record<string, Setting> = {};
        for (const p of products) map[p.slug] = { available: true, hidden: false, discount: 0 };
        for (const s of data ?? []) map[s.slug] = { available: s.available, hidden: Boolean(s.hidden), discount: s.discount ?? 0 };
        setSettings(map);
        setRows(Object.fromEntries((data ?? []).map((r) => [r.slug, r])));
      })
      .catch(() => toast({ id: "stock", tone: "attention", message: "تعذّر تحميل المنتجات. حدّث الصفحة." }));
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void load(), [toast]);

  // Saves the editor. A new product is created (never over an existing one: the slug is new and
  // the database refuses a second row with the same slug) and starts hidden.
  async function saveProduct(e: EditorSave, isNew: boolean): Promise<boolean> {
    const fields = {
      nameAr: e.nameAr,
      nameEn: e.nameEn,
      price: e.price,
      line: e.line,
      images: e.images,
      description: e.description,
      nutritionImage: e.nutritionImage,
      ingredients: e.ingredients,
      allergens: e.allergens,
      comingSoon: e.comingSoon,
      sort: e.sort,
    };
    let res;
    if (isNew) {
      res = await dataClient.models.ProductSetting.create({ slug: e.slug, available: true, hidden: true, discount: 0, custom: true, ...fields });
    } else {
      res = await dataClient.models.ProductSetting.update({ slug: e.slug, ...fields });
      if (!res.data) res = await dataClient.models.ProductSetting.create({ slug: e.slug, ...(settings?.[e.slug] ?? { available: true, hidden: false, discount: 0 }), ...fields });
    }
    if (!res.data || res.errors?.length) {
      console.error("product save failed", res.errors);
      return false;
    }
    await load();
    await stock.refresh();
    setEditing(null);
    toast({ id: "stock", message: isNew ? `${e.nameAr}: انضاف، وهو مخفي. اضغط «ظاهر» لما يكون جاهز.` : `${e.nameAr ?? getProduct(e.slug)?.nameAr}: انحفظ` });
    return true;
  }

  const editorFor = (p: Product | null) => (
    <ProductEditor
      product={p}
      base={p && isBaseProduct(p.slug) ? baseProduct(p.slug) : null}
      initial={rowFor(p, p ? rows[p.slug] : undefined)}
      takenSlugs={[...products.map((x) => x.slug), ...Object.keys(rows)]}
      onSave={saveProduct}
      onCancel={() => setEditing(null)}
    />
  );

  async function save(slug: string, nameAr: string, change: Partial<Setting>, done: string) {
    if (!settings) return;
    setSaving(slug);
    let res = await dataClient.models.ProductSetting.update({ slug, ...change });
    if (!res.data) res = await dataClient.models.ProductSetting.create({ slug, ...settings[slug], ...change });
    setSaving(null);
    if (!res.data || res.errors?.length) {
      console.error("product setting update failed", res.errors);
      toast({ id: "stock", tone: "attention", message: `تعذّر حفظ ${nameAr}. حاول مجددًا.` });
      return false;
    }
    setSettings({ ...settings, [slug]: { ...settings[slug], ...change } });
    void stock.refresh();
    toast({ id: "stock", message: `${nameAr}: ${done}` });
    return true;
  }

  return (
    <section className="admin-section admin-section--screen">
      <WholesalePrice />
      <div className="products-head">
        <h2>المنتجات</h2>
        <button type="button" className="btn btn--small" onClick={() => setEditing("new")} disabled={editing === "new"}>
          + منتج جديد
        </button>
      </div>
      {editing === "new" && editorFor(null)}
      <p className="hint">
        لكل نكهة: «متوفر» أو «نفدت الكمية»، «ظاهر» أو «مخفي» (يختفي من المتجر ويبقى بالنظام وبالطلبات القديمة، والفريق يگدر يبيعه)،
        وخصم بالدينار على العلبة يشوفه الزبون. يظهر التغيير بالمتجر فوراً.
      </p>
      {settings === null ? (
        <p className="panel-loading">جارٍ تحميل المنتجات…</p>
      ) : (
        <ul className="stock-list">
          {products.map((p) => {
            const st = settings[p.slug];
            const typed = discountText[p.slug] ?? (st.discount ? String(st.discount) : "");
            const off = cleanDiscount(typed, p.price);
            const busy = saving === p.slug;
            return (
              <li key={p.slug} className={`stock-item${st.hidden ? " is-hidden" : ""}`}>
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="stock-item__thumb" src={p.image} alt="" />
                ) : (
                  <span className="stock-item__thumb" />
                )}
                <span className="stock-item__name">
                  {p.nameAr}
                  {p.custom && <span className="stock-item__tag">جديد</span>}
                  {p.comingSoon && <span className="stock-item__tag">قريباً</span>}
                  {st.hidden && <span className="stock-item__tag">مخفي</span>}
                  <small dir="ltr">{p.nameEn}</small>
                </span>
                <span className="stock-switch" role="group" aria-label={`حالة ${p.nameAr}`}>
                  <button type="button" className="is-on" aria-pressed={st.available} disabled={busy} onClick={() => st.available || void save(p.slug, p.nameAr, { available: true }, "متوفر")}>
                    متوفر
                  </button>
                  <button type="button" className="is-off" aria-pressed={!st.available} disabled={busy} onClick={() => !st.available || void save(p.slug, p.nameAr, { available: false }, "نفدت الكمية")}>
                    نفدت الكمية
                  </button>
                </span>
                <span className="stock-switch" role="group" aria-label={`ظهور ${p.nameAr} بالمتجر`}>
                  <button type="button" className="is-on" aria-pressed={!st.hidden} disabled={busy} onClick={() => !st.hidden || void save(p.slug, p.nameAr, { hidden: false }, "ظاهر بالمتجر")}>
                    ظاهر
                  </button>
                  <button type="button" className="is-off" aria-pressed={st.hidden} disabled={busy} onClick={() => st.hidden || void save(p.slug, p.nameAr, { hidden: true }, "مخفي من المتجر")}>
                    مخفي
                  </button>
                </span>
                <form
                  className="stock-discount"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save(p.slug, p.nameAr, { discount: off }, off ? `خصم ${formatIQD(off)}، السعر ${formatIQD(p.price - off)}` : "بلا خصم").then(
                      (ok) => ok && setDiscountText((t) => ({ ...t, [p.slug]: off ? String(off) : "" })),
                    );
                  }}
                >
                  <label>
                    خصم على العلبة (دينار)
                    <input
                      inputMode="numeric"
                      dir="ltr"
                      placeholder="0"
                      value={typed}
                      onChange={(e) => setDiscountText((t) => ({ ...t, [p.slug]: e.target.value.replace(/[^\d]/g, "") }))}
                    />
                  </label>
                  <button type="submit" className="btn btn--quiet btn--small" disabled={busy || off === st.discount}>
                    حفظ
                  </button>
                  <small>
                    {off ? (
                      <>
                        <del>{formatIQD(p.price)}</del> ← <strong>{formatIQD(p.price - off)}</strong>
                      </>
                    ) : (
                      `السعر ${formatIQD(p.price)}`
                    )}
                  </small>
                </form>
                <button type="button" className="btn btn--quiet btn--small stock-item__edit" onClick={() => setEditing(editing === p.slug ? null : p.slug)}>
                  {editing === p.slug ? "إغلاق" : "تعديل"}
                </button>
                {editing === p.slug && <div className="stock-item__editor">{editorFor(p)}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// The default wholesale (B2B) jar price: filled in on every new wholesale order, and can still
// be changed on the order itself. Retail stays the site price.
function WholesalePrice() {
  const toast = useToast();
  const [saved, setSaved] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadWholesalePrice().then((p) => {
      setSaved(p);
      setText(String(p));
    });
  }, []);
  const value = cleanUnitPrice(text);

  async function save() {
    if (!value || busy) return;
    setBusy(true);
    const ok = await saveWholesalePrice(value);
    setBusy(false);
    if (!ok) return toast({ id: "wholesale", tone: "attention", message: "تعذّر حفظ سعر الجملة. حاول مجددًا." });
    setSaved(value);
    toast({ id: "wholesale", message: `سعر الجملة صار ${formatIQD(value)} للعلبة.` });
  }

  return (
    <div className="wholesale-price">
      <h2>سعر الجملة</h2>
      <p className="hint">ينكتب تلقائياً بكل طلب جملة جديد، وتگدر تغيّره بالطلب نفسه. سعر المفرد يبقى سعر الموقع.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className={text && !value ? "has-error" : undefined}>
          سعر العلبة (دينار)
          <input inputMode="numeric" dir="ltr" value={text} onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ""))} disabled={saved === null} />
        </label>
        <button type="submit" className="btn" disabled={!value || value === saved || busy}>
          حفظ
        </button>
      </form>
    </div>
  );
}
