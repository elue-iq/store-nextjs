import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getProduct, hasFacts, hasKcal, kcalText, kcalUnitAr, products } from "@/lib/products";
import { containsText } from "@/lib/care";
import { NutritionTop } from "@/components/NutritionTop";
import { NutritionBar } from "@/components/NutritionBar";
import { IconInfo } from "@/components/LinkIcons";
import { loadCatalog, tryLoadCatalog } from "@/lib/catalog-server";

// One product's calories, nutrition-facts photo and ingredients, exactly as set on /admin.
export const revalidate = 30;
export const dynamicParams = true;

export async function generateStaticParams() {
  await tryLoadCatalog();
  return products.filter(hasFacts).map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  await loadCatalog();
  const p = getProduct(slug);
  if (!p || !hasFacts(p)) return {};
  return {
    title: `${p.nameAr}: السعرات والمكونات`,
    description: [hasKcal(p) ? `${kcalText(p)} ${kcalUnitAr(p)}.` : "", "القيم الغذائية والمكونات."].filter(Boolean).join(" "),
    alternates: { canonical: `/nutrition/${p.slug}` },
  };
}

export default async function FlavorNutritionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await loadCatalog();
  const p = getProduct(slug);
  if (!p || !hasFacts(p)) notFound();
  const contains = containsText(p);
  const ingredients = (p.ingredients ?? "").replace(/[.،\s]+$/, "").split(/[،,]\s*/).filter(Boolean);

  return (
    <div className="lk">
      <NutritionTop back />
      {p.image ? (
        <Image className="nf-hero" src={p.image} alt={p.nameAr} width={800} height={800} sizes="(max-width: 560px) 100vw, 520px" priority />
      ) : (
        <div className="nf-hero nf-hero--choc" style={{ background: p.band }} aria-hidden="true">
          <span dir="ltr">ÉLUE</span>
        </div>
      )}
      <div className="nf-name">
        <h1>{p.nameAr}</h1>
        <span className="nf-card__en" dir="ltr">
          {p.nameEn}
        </span>
        {p.taste && <p>{p.taste}</p>}
      </div>

      {(hasKcal(p) || p.size) && (
        <div className="nf-kcal">
          {hasKcal(p) && (
            <div style={{ background: p.band }} className="nf-kcal__piece">
              <strong dir="ltr">{kcalText(p)}</strong>
              <span>{kcalUnitAr(p)}</span>
            </div>
          )}
          {p.size && (
            <div className="nf-kcal__serving">
              <span>{p.size}</span>
            </div>
          )}
        </div>
      )}

      {p.nutritionPhoto && (
        <section className="nf-facts" aria-labelledby="facts-title">
          <h2 id="facts-title">القيم الغذائية</h2>
          <a href={p.nutritionPhoto} target="_blank" rel="noopener">
            <Image
              src={p.nutritionPhoto}
              alt={`القيم الغذائية: ${p.nameAr}`}
              width={1000}
              height={1400}
              sizes="(max-width: 560px) 100vw, 520px"
              style={{ width: "100%", height: "auto", marginTop: 10 }}
            />
          </a>
        </section>
      )}

      {(ingredients.length > 0 || contains) && (
        <section className="nf-ingredients" aria-labelledby="ing-title">
          {ingredients.length > 0 && (
            <>
              <h2 id="ing-title">المكونات</h2>
              <ul className="nf-tags nf-tags--plain">
                {ingredients.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          )}
          {contains && (
            <p className="nf-allergy">
              <IconInfo />
              <span>
                <strong>يحتوي على:</strong> {contains}.
              </span>
            </p>
          )}
        </section>
      )}

      <NutritionBar slug={p.slug} />
    </div>
  );
}
