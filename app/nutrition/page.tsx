import type { Metadata } from "next";
import Image from "next/image";
import { chocolates, products } from "@/lib/products";
import { FlavorCardLink, NutritionTop } from "@/components/NutritionTop";
import { NutritionBar } from "@/components/NutritionBar";
import { IconForward } from "@/components/LinkIcons";
import { loadCatalog } from "@/lib/catalog-server";

// The product list can change on /admin: rebuilt at most every 30 s.
export const revalidate = 30;

// Every flavor's calories, nutrition facts and ingredients: the list. Reached from the links
// page (the jar's QR) and from the shop. Each flavor stays here even when it is not on sale,
// since someone may be holding its jar. The truffles first, then the chocolate line.
export const metadata: Metadata = {
  title: "السعرات والمكونات",
  description: "سعرات كل نكهة من ترافل وشوكولاتة ÉLUE، والقيم الغذائية والمكونات كما على الملصق.",
  alternates: { canonical: "/nutrition" },
};

const TAGS = ["بلا سكر مضاف", "خضار 60% وأكثر", "بلا مواد حافظة", "مكانها الثلاجة"];

export default async function NutritionPage() {
  await loadCatalog();
  const flavors = products.filter((p) => p.nutrition);
  const chocs = chocolates.filter((p) => p.chocLabel);
  return (
    <div className="lk">
      <NutritionTop />
      <div className="nf-intro">
        <h1>شنو داخل علبتكم؟</h1>
        <p>اختاروا النكهة اللي بإيدكم، وتشوفون سعراتها ومكوناتها.</p>
      </div>
      <h2 className="nf-section">ترافل</h2>
      <ul className="nf-list">
        {flavors.map((p, i) => (
          <li key={p.slug}>
            <FlavorCardLink href={`/nutrition/${p.slug}`} className="nf-card">
              {p.image && <Image src={p.image} alt="" width={168} height={168} sizes="84px" priority={i < 4} />}
              <span className="nf-card__text">
                <strong>{p.nameAr}</strong>
                <span className="nf-card__en" dir="ltr">
                  {p.nameEn}
                </span>
                <span className="nf-card__kcal">
                  <span className="nf-chip" style={{ background: p.band }}>
                    <span dir="ltr">{p.kcalPerPiece}</span> سعرة
                  </span>
                  معدل الحبة
                </span>
              </span>
              <IconForward />
            </FlavorCardLink>
          </li>
        ))}
      </ul>
      <p className="nf-mix">علبتكم ميكس؟ كل حبة بيها من وحدة من هالنكهات الأربع.</p>
      <ul className="nf-tags">
        {TAGS.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>

      {chocs.length > 0 && (
        <>
          <h2 className="nf-section">شوكولاتة</h2>
          <ul className="nf-list">
            {chocs.map((p) => (
              <li key={p.slug}>
                <FlavorCardLink href={`/nutrition/${p.slug}`} className="nf-card">
                  <span className="nf-swatch" style={{ background: p.band }} aria-hidden="true" dir="ltr">
                    ÉLUE
                  </span>
                  <span className="nf-card__text">
                    <strong>{p.nameAr}</strong>
                    <span className="nf-card__en" dir="ltr">
                      {p.nameEn}
                    </span>
                    <span className="nf-card__kcal">
                      <span className="nf-chip" style={{ background: p.band }}>
                        <span dir="ltr">{p.kcalPer10g}</span> سعرة
                      </span>
                      لكل 10 غ
                    </span>
                  </span>
                  <IconForward />
                </FlavorCardLink>
              </li>
            ))}
          </ul>
        </>
      )}
      <NutritionBar />
    </div>
  );
}
