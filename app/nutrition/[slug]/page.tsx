import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getProduct, lineOf, products, type Nutrition, type Product } from "@/lib/products";
import { NutritionTop } from "@/components/NutritionTop";
import { NutritionBar } from "@/components/NutritionBar";
import { IconInfo } from "@/components/LinkIcons";
import { loadCatalog } from "@/lib/catalog-server";

// The product list can change on /admin: rebuilt at most every 30 s.
export const revalidate = 30;

// One flavor's calories, nutrition facts (same numbers as its printed label) and ingredients.
// The chocolate line too: per 10 g and per 100 g, as on its label.
export async function generateStaticParams() {
  await loadCatalog();
  return products.filter((p) => p.nutrition || p.chocLabel).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  await loadCatalog();
  const p = getProduct(slug);
  if (p?.chocLabel && lineOf(p) === "chocolate") {
    return {
      title: `${p.nameAr}: السعرات والمكونات`,
      description: `${p.kcalPer10g} سعرة لكل 10 غ، العبوة ${p.packG} غ تقريباً. القيم الغذائية والمكونات.`,
      alternates: { canonical: `/nutrition/${p.slug}` },
    };
  }
  if (!p?.nutrition) return {};
  return {
    title: `${p.nameAr}: السعرات والمكونات`,
    description: `${p.nutrition.kcalPiece} سعرة معدل الحبة، ${p.nutrition.kcalServing} للحصة (3 حبات). القيم الغذائية والمكونات.`,
    alternates: { canonical: `/nutrition/${p.slug}` },
  };
}

// Label rows per serving; a sub-row belongs to the row above it.
function rows(n: Nutrition) {
  const g = (v: number) => (v === 0 || !Number.isInteger(v) ? String(v) : v.toFixed(1));
  return [
    { label: "الدهون", value: g(n.fatG), unit: "غ" },
    { label: "منها مشبعة", value: g(n.satFatG), unit: "غ", sub: true },
    { label: "الكربوهيدرات", value: g(n.carbG), unit: "غ" },
    { label: "الألياف", value: g(n.fibreG), unit: "غ", sub: true },
    { label: "السكريات", value: g(n.sugarsG), unit: "غ", sub: true },
    { label: "سكر مضاف", value: g(n.addedSugarsG), unit: "غ", sub: true },
    { label: "مالتيتول", value: g(n.maltitolG), unit: "غ", sub: true },
    { label: "البروتين", value: g(n.proteinG), unit: "غ" },
    { label: "الصوديوم", value: String(n.sodiumMg), unit: "ملغ" },
  ];
}

export default async function FlavorNutritionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await loadCatalog();
  const p = getProduct(slug);
  if (p?.chocLabel && lineOf(p) === "chocolate") return <ChocolateNutrition p={p} />;
  if (!p?.nutrition) notFound();
  const n = p.nutrition;
  const ingredients = n.ingredientsAr.replace(/[.،\s]+$/, "").split(/،\s*/);

  return (
    <div className="lk">
      <NutritionTop back />
      {p.image && (
        <Image className="nf-hero" src={p.image} alt={p.nameAr} width={800} height={800} sizes="(max-width: 560px) 100vw, 520px" priority />
      )}
      <div className="nf-name">
        <h1>{p.nameAr}</h1>
        <span className="nf-card__en" dir="ltr">
          {p.nameEn}
        </span>
        <p>{p.taste}</p>
      </div>

      <div className="nf-kcal">
        <div style={{ background: p.band }} className="nf-kcal__piece">
          <strong dir="ltr">{n.kcalPiece}</strong>
          <span>سعرة · معدل الحبة</span>
        </div>
        <div className="nf-kcal__serving">
          <strong dir="ltr">{n.kcalServing}</strong>
          <span>سعرة · الحصة (3 حبات)</span>
        </div>
      </div>

      <section className="nf-facts" aria-labelledby="facts-title">
        <h2 id="facts-title">القيم الغذائية</h2>
        <p>
          للحصة: 3 حبات (<span dir="ltr">{n.servingG}</span> غ)
        </p>
        <dl>
          <div className="nf-facts__row nf-facts__row--total">
            <dt>السعرات الحرارية</dt>
            <dd>
              <span dir="ltr">{n.kcalServing}</span> سعرة
            </dd>
          </div>
          {rows(n).map((r) => (
            <div key={r.label} className={`nf-facts__row${r.sub ? " nf-facts__row--sub" : ""}`}>
              <dt>{r.label}</dt>
              <dd>
                <span dir="ltr">{r.value}</span> {r.unit}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="nf-ingredients" aria-labelledby="ing-title">
        <h2 id="ing-title">المكونات</h2>
        <ul className="nf-tags nf-tags--plain">
          {ingredients.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="nf-allergy">
          <IconInfo />
          <span>
            <strong>يحتوي على:</strong> {n.containsAr}
          </span>
        </p>
        <p className="nf-note">
          القيم تقديرية من مكونات الوصفة، ووزن الحبات يختلف شوية.{" "}
          <a href={n.image} target="_blank" rel="noopener">
            شوفوا الملصق المطبوع على العلبة
          </a>
        </p>
      </section>

      <NutritionBar slug={p.slug} />
    </div>
  );
}

// Label rounding: one decimal under 10, whole numbers above.
const amount = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));

// A chocolate: no pieces, so calories per 10 g and per pack, and the facts per 10 g and 100 g.
function ChocolateNutrition({ p }: { p: Product }) {
  const l = p.chocLabel!;
  const per100 = l.per100;
  const kcal100 = p.kcalPer100g ?? (p.kcalPer10g ?? 0) * 10;
  const facts = [
    { label: "الدهون", v: per100.fatG, unit: "غ" },
    { label: "منها مشبعة", v: per100.satFatG, unit: "غ", sub: true },
    { label: "الكربوهيدرات", v: per100.carbG, unit: "غ" },
    { label: "الألياف", v: per100.fibreG, unit: "غ", sub: true },
    { label: "السكريات", v: per100.sugarsG, unit: "غ", sub: true },
    { label: "البروتين", v: per100.proteinG, unit: "غ" },
    { label: "الصوديوم", v: per100.sodiumMg, unit: "ملغ", whole: true },
  ];
  const ingredients = l.ingredientsAr.replace(/[.،\s]+$/, "").split(/،\s*/);

  return (
    <div className="lk">
      <NutritionTop back />
      <div className="nf-hero nf-hero--choc" style={{ background: p.band }} aria-hidden="true">
        <span dir="ltr">ÉLUE</span>
      </div>
      <div className="nf-name">
        <h1>{p.nameAr}</h1>
        <span className="nf-card__en" dir="ltr">
          {p.nameEn}
        </span>
        <p>{p.taste}</p>
      </div>

      <div className="nf-kcal">
        <div style={{ background: p.band }} className="nf-kcal__piece">
          <strong dir="ltr">{p.kcalPer10g}</strong>
          <span>سعرة · لكل 10 غ</span>
        </div>
        {p.packG ? (
          <div className="nf-kcal__serving">
            <strong dir="ltr">{Math.round((p.packG * kcal100) / 100)}</strong>
            <span>سعرة · العبوة ({p.packG} غ تقريباً)</span>
          </div>
        ) : null}
      </div>

      <section className="nf-facts nf-facts--two" aria-labelledby="facts-title">
        <h2 id="facts-title">القيم الغذائية</h2>
        <dl>
          <div className="nf-facts__row nf-facts__row--head">
            <dt />
            <dd>لكل 10 غ</dd>
            <dd>لكل 100 غ</dd>
          </div>
          <div className="nf-facts__row nf-facts__row--total">
            <dt>السعرات الحرارية</dt>
            <dd>
              <span dir="ltr">{Math.round(kcal100 / 10)}</span>
            </dd>
            <dd>
              <span dir="ltr">{kcal100}</span>
            </dd>
          </div>
          {facts.map((r) => (
            <div key={r.label} className={`nf-facts__row${r.sub ? " nf-facts__row--sub" : ""}`}>
              <dt>{r.label}</dt>
              <dd>
                <span dir="ltr">{r.whole ? Math.round(r.v / 10) : amount(r.v / 10)}</span> {r.unit}
              </dd>
              <dd>
                <span dir="ltr">{r.whole ? Math.round(r.v) : amount(r.v)}</span> {r.unit}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="nf-ingredients" aria-labelledby="ing-title">
        <h2 id="ing-title">المكونات</h2>
        <ul className="nf-tags nf-tags--plain">
          {ingredients.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p className="nf-allergy">
          <IconInfo />
          <span>
            <strong>يحتوي على:</strong> {l.containsAr}
          </span>
        </p>
        <p className="nf-note">
          القيم تقديرية من مكونات الوصفة، ووزن العبوة يختلف شوية.{" "}
          <a href={l.image} target="_blank" rel="noopener">
            شوفوا الملصق كامل
          </a>
        </p>
      </section>

      <NutritionBar slug={p.slug} />
    </div>
  );
}
