import type { Metadata } from "next";
import Image from "next/image";
import { chocolates, hasFacts, hasKcal, kcalText, kcalUnitAr, truffles, type Product } from "@/lib/products";
import { FlavorCardLink, NutritionTop } from "@/components/NutritionTop";
import { NutritionBar } from "@/components/NutritionBar";
import { IconForward } from "@/components/LinkIcons";
import { loadCatalog } from "@/lib/catalog-server";

// Every product's calories, nutrition facts and ingredients, as set on /admin: the list. Reached
// from the links page (the jar's QR) and from the shop. A product stays here even when it is not on
// sale, since someone may be holding its jar. The truffles first, then the chocolate line.
export const revalidate = 30;

export const metadata: Metadata = {
  title: "السعرات والمكونات",
  description: "سعرات كل نكهة من ترافل وشوكولاتة ÉLUE، والقيم الغذائية والمكونات كما على الملصق.",
  alternates: { canonical: "/nutrition" },
};

function Card({ p, priority }: { p: Product; priority: boolean }) {
  return (
    <li>
      <FlavorCardLink href={`/nutrition/${p.slug}`} className="nf-card">
        {p.image ? (
          <Image src={p.image} alt="" width={168} height={168} sizes="84px" priority={priority} />
        ) : (
          <span className="nf-swatch" style={{ background: p.band }} aria-hidden="true" dir="ltr">
            ÉLUE
          </span>
        )}
        <span className="nf-card__text">
          <strong>{p.nameAr}</strong>
          <span className="nf-card__en" dir="ltr">
            {p.nameEn}
          </span>
          {hasKcal(p) && (
            <span className="nf-card__kcal">
              <span className="nf-chip" style={{ background: p.band }}>
                <span dir="ltr">{kcalText(p)}</span> kcal
              </span>
              {kcalUnitAr(p)}
            </span>
          )}
        </span>
        <IconForward />
      </FlavorCardLink>
    </li>
  );
}

export default async function NutritionPage() {
  await loadCatalog();
  const flavors = truffles.filter(hasFacts);
  const chocs = chocolates.filter(hasFacts);
  return (
    <div className="lk">
      <NutritionTop />
      <div className="nf-intro">
        <h1>شنو داخل علبتكم؟</h1>
        <p>اختاروا النكهة اللي بإيدكم، وتشوفون سعراتها ومكوناتها.</p>
      </div>
      {flavors.length > 0 && (
        <>
          <h2 className="nf-section">ترافل</h2>
          <ul className="nf-list">
            {flavors.map((p, i) => (
              <Card key={p.slug} p={p} priority={i < 4} />
            ))}
          </ul>
        </>
      )}
      {chocs.length > 0 && (
        <>
          <h2 className="nf-section">شوكولاتة</h2>
          <ul className="nf-list">
            {chocs.map((p) => (
              <Card key={p.slug} p={p} priority={false} />
            ))}
          </ul>
        </>
      )}
      <NutritionBar />
    </div>
  );
}
