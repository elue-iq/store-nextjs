import type { Metadata } from "next";
import { Listed, ProductPrice } from "@/components/ProductPrice";
import Image from "next/image";
import { ProductGallery } from "@/components/ProductGallery";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProduct, hasKcal, kcalText, kcalUnitAr, kcalUnitEn, lineOf, mixParts, products, sameLine, sharedPointsFor } from "@/lib/products";
import { formatIQD, siteUrl } from "@/lib/site";
import { JarLabel } from "@/components/JarLabel";
import { ALLERGEN_WORD } from "@/lib/care";
import type { Product } from "@/lib/products";
import { ProductBuyBox } from "@/components/AddToCart";
import { CareNote, ProductSeen } from "@/components/CareNote";
import { PixelViewContent } from "@/components/MetaPixel";
import { loadCatalog } from "@/lib/catalog-server";

// The product list can change on /admin: rebuilt at most every 30 s.
export const revalidate = 30;

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  await loadCatalog();
  return products.map((p) => ({ slug: p.slug }));
}

// Products added on /admin after the build get their page on first visit.
export const dynamicParams = true;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  await loadCatalog();
  const product = getProduct(slug);
  if (!product) return {};
  if (lineOf(product) === "chocolate") {
    const title = product.nameEn;
    const description = hasKcal(product)
      ? `${product.nameAr}: ${kcalText(product)} سعرة لكل 10 غ، محسوبة من الوصفة. ${formatIQD(product.price)} للعبوة (${product.packG} غ تقريباً).`
      : `${product.nameAr}: ${product.taste}. ${formatIQD(product.price)} للعبوة.`;
    return {
      title,
      description,
      alternates: { canonical: `/products/${product.slug}` },
      openGraph: { title: `ÉLUE ${title}`, description, url: `/products/${product.slug}`, siteName: "ÉLUE", type: "website", locale: "ar_IQ" },
    };
  }
  const title = `${product.nameEn} Truffles`;
  const description = !hasKcal(product)
    ? `${product.nameAr}: ${product.taste}. ${formatIQD(product.price)} للعلبة.`
    : product.nutrition
    ? `${product.nameAr}: ${kcalText(product)} سعرة حرارية في المتوسط لكل قطعة، بلا سكر مضاف. ${formatIQD(product.price)} للعلبة.`
    : `${product.nameAr}: ${product.taste}، ${kcalText(product)} سعرة حرارية للقطعة حسب النكهة، بلا سكر مضاف. ${formatIQD(product.price)} للعلبة.`;
  const images = product.image ? [{ url: product.image, width: 1400, height: 1400, alt: `ÉLUE ${product.nameEn}` }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: { title: `ÉLUE ${title}`, description, url: `/products/${product.slug}`, siteName: "ÉLUE", type: "website", locale: "ar_IQ", images },
    twitter: { card: "summary_large_image", images: product.image ? [product.image] : undefined },
  };
}

// Photos after the main one, and the nutrition-facts photo set on /admin (it replaces the printed
// label's picture on the page).
const morePhotos = (p: Product) => (p.images ?? []).slice(1).map((src, i) => ({ src, alt: `ÉLUE ${p.nameEn} ${i + 2}` }));
const descLines = (p: Product) => (p.description ?? "").split("\n").map((x) => x.trim()).filter(Boolean);

// A product's own description (set on /admin), its ingredients and its nutrition-facts photo.
function AdminDetails({ product, withLabel }: { product: Product; withLabel: boolean }) {
  const contains = product.custom ? product.allergens.map((a) => ALLERGEN_WORD[a]).join("، ") : "";
  return (
    <>
      {product.ingredientsText && (
        <>
          <h2 className="product__subhead">المكونات</h2>
          <p style={{ whiteSpace: "pre-line" }}>{product.ingredientsText}</p>
        </>
      )}
      {contains && (
        <p className="product__allergy">
          <strong>يحتوي على:</strong> {contains}.
        </p>
      )}
      {withLabel && product.nutritionPhoto && (
        <>
          <h2 className="product__subhead" id="nutrition">القيم الغذائية</h2>
          <figure className="product__label">
            <Image src={product.nutritionPhoto} alt={`القيم الغذائية: ${product.nameAr}`} width={1000} height={1400} sizes="(max-width: 700px) 100vw, 480px" style={{ height: "auto" }} />
          </figure>
        </>
      )}
    </>
  );
}

// The chocolate line: plain chocolate, so none of the truffles' claims (no added sugar, vegetables,
// the jar, the fridge). Calories per 10 g and per 100 g from the recipe.
function ChocolatePage({ slug }: { slug: string }) {
  const product = getProduct(slug)!;
  const others = sameLine(product);
  const l = product.chocLabel;
  return (
    <>
      <section className="product">
        <div className="product__visual">
          <ProductGallery
            photo={<JarLabel product={product} size="large" preload />}
            photos={morePhotos(product)}
            labels={
              product.nutritionPhoto
                ? [{ image: product.nutritionPhoto, alt: `القيم الغذائية: ${product.nameAr}`, href: "#nutrition" }]
                : l
                  ? [{ image: l.image, alt: `القيم الغذائية: ${product.nameAr}`, href: "#nutrition" }]
                  : []
            }
          />
        </div>
        <div className="product__info">
          <Link href="/#chocolate" className="back-link">
            كل الشوكولاتة
          </Link>
          <h1>{product.nameAr}</h1>
          <p className="product__en" dir="ltr">
            {product.nameEn}
          </p>
          {hasKcal(product) && (
            <p className="product__kcal">
              <strong dir="ltr">{kcalText(product)} kcal</strong>
              <span>{kcalUnitAr(product)}</span>
            </p>
          )}
          {product.packG && product.kcalPer100g ? (
            <p className="product__pack">
              العبوة {product.packG} غ تقريباً، فيها حوالي {Math.round((product.packG * product.kcalPer100g) / 100)} سعرة.
            </p>
          ) : null}
          <ProductPrice slug={product.slug} suffix=" للعبوة" className="product__price" />
          <ProductSeen slug={product.slug} />
          <CareNote slug={product.slug} />
          <ProductBuyBox slug={product.slug} />

          <h2 className="product__subhead">ما الذي يميّزها؟</h2>
          {descLines(product).length ? (
            descLines(product).map((line) => <p key={line}>{line}</p>)
          ) : (
            <ul className="product__points">
              <li>{product.taste}</li>
            </ul>
          )}

          <AdminDetails product={product} withLabel={Boolean(product.nutritionPhoto)} />

          {l && !product.nutritionPhoto && (
            <>
              <h2 className="product__subhead">المكونات</h2>
              <p>{l.ingredientsAr}</p>
              <p className="product__allergy">
                <strong>يحتوي على:</strong> {l.containsAr}
              </p>

              <h2 className="product__subhead" id="nutrition">القيم الغذائية</h2>
              <figure className="product__label">
                <Image
                  src={l.image}
                  alt={`القيم الغذائية والمكونات: ${product.nameAr}. ${product.kcalPer10g} سعرة حرارية لكل 10 غ، ${product.kcalPer100g} لكل 100 غ.`}
                  width={1000}
                  height={1367}
                  sizes="(max-width: 700px) 100vw, 480px"
                />
                <figcaption>القيم لكل 10 غ ولكل 100 غ، تقديرية من مكونات الوصفة.</figcaption>
              </figure>
            </>
          )}
        </div>
      </section>

      {others.length > 0 && (
        <section className="section others">
          <h2>شوكولاتة أخرى</h2>
          <div className="others__grid">
            {others.map((p) => (
              <Listed key={p.slug} slug={p.slug}>
                <Link href={`/products/${p.slug}`} className="others__item">
                  <JarLabel product={p} />
                  <span>{p.nameAr}</span>
                </Link>
              </Listed>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  await loadCatalog();
  const product = getProduct(slug);
  if (!product) notFound();

  if (lineOf(product) === "chocolate") return <ChocolatePage slug={product.slug} />;
  const others = sameLine(product);
  const parts = mixParts(product); // the flavors inside a mixed jar
  const n = product.nutrition;

  // Product details for Google (price, availability, photo).
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `ÉLUE ${product.nameEn} Chocolate Truffles`,
    alternateName: product.nameAr,
    image: product.image ? (product.image.startsWith("http") ? product.image : `${siteUrl()}${product.image}`) : undefined,
    description: hasKcal(product) ? `${product.taste}. ${kcalText(product)} kcal ${kcalUnitEn(product)}, no added sugar.` : product.taste,
    brand: { "@type": "Brand", name: "ÉLUE" },
    // Only a single flavor has one label to quote; a mixed jar sends none.
    nutrition: n
      ? {
          "@type": "NutritionInformation",
          servingSize: `3 pieces (${n.servingG} g)`,
          calories: `${n.kcalServing} kcal`,
          fatContent: `${n.fatG} g`,
          saturatedFatContent: `${n.satFatG} g`,
          sodiumContent: `${n.sodiumMg} mg`,
          carbohydrateContent: `${n.carbG} g`,
          fiberContent: `${n.fibreG} g`,
          sugarContent: `${n.sugarsG} g`,
          proteinContent: `${n.proteinG} g`,
        }
      : undefined,
    offers: {
      "@type": "Offer",
      url: `${siteUrl()}/products/${product.slug}`,
      price: product.price,
      priceCurrency: "IQD",
      availability: "https://schema.org/InStock",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <section className="product">
        <div className="product__visual">
          <ProductGallery
            photo={<JarLabel product={product} size="large" preload />}
            photos={morePhotos(product)}
            labels={
              product.nutritionPhoto
                ? [{ image: product.nutritionPhoto, alt: `القيم الغذائية: ${product.nameAr}`, href: "#nutrition" }]
                : n
                ? [{ image: n.image, alt: `القيم الغذائية: ${product.nameAr}`, href: "#nutrition" }]
                : parts.flatMap((p) =>
                    p.nutrition
                      ? [{ image: p.nutrition.image, alt: `القيم الغذائية: ${p.nameAr}`, href: `/products/${p.slug}#nutrition`, name: p.nameAr }]
                      : [],
                  )
            }
          />
        </div>
        <div className="product__info">
          <Link href="/#flavors" className="back-link">
            كل النكهات
          </Link>
          <h1>{product.nameAr}</h1>
          <p className="product__en" dir="ltr">
            {product.nameEn}
          </p>
          {hasKcal(product) && (
            <p className="product__kcal">
              <strong dir="ltr">{kcalText(product)} kcal</strong>
              <span>{kcalUnitAr(product)}</span>
            </p>
          )}
          <ProductPrice slug={product.slug} suffix=" للعلبة" className="product__price" />
          <PixelViewContent slug={product.slug} />
          <ProductSeen slug={product.slug} />
          <CareNote slug={product.slug} />
          <ProductBuyBox slug={product.slug} />

          <h2 className="product__subhead">ما الذي يميّزها؟</h2>
          {descLines(product).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {/* Products added on /admin: only what the team wrote (no shared claims like «no added sugar»). */}
          <ul className="product__points">
            {!descLines(product).length && product.taste && <li>{product.taste}</li>}
            {!product.custom && sharedPointsFor(product).map((point) => (
              <li key={point}>{point}</li>
            ))}
            {product.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>

          {product.custom ? (
            <AdminDetails product={product} withLabel />
          ) : n ? (
            <>
              <h2 className="product__subhead">المكونات</h2>
              <p>{n.ingredientsAr}</p>
              <p className="product__allergy">
                <strong>يحتوي على:</strong> {n.containsAr}
              </p>

              <h2 className="product__subhead" id="nutrition">القيم الغذائية</h2>
              <figure className="product__label">
                <Image
                  src={product.nutritionPhoto ?? n.image}
                  alt={`القيم الغذائية والمكونات: ${product.nameAr}. ${n.kcalServing} سعرة حرارية للحصة (3 حبات)، ${n.kcalPiece} للحبة.`}
                  width={1000}
                  height={1556}
                  sizes="(max-width: 700px) 100vw, 480px"
                />
                <figcaption>
                  الحصة 3 حبات ({n.servingG} غ)، والحبة الواحدة {n.pieceG} غ. القيم تقديرية من مكونات الوصفة.{" "}
                  <Link href="/nutrition">قارنوا السعرات بين كل النكهات</Link>
                </figcaption>
              </figure>
            </>
          ) : (
            <>
              {/* A mixed jar: each piece is one of these flavors, with that flavor's own label. */}
              <h2 className="product__subhead">النكهات داخل العلبة</h2>
              <ul className="product__points">
                {parts.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/products/${p.slug}`}>{p.nameAr}</Link>: <span dir="ltr">{kcalText(p)} kcal</span> متوسط القطعة
                  </li>
                ))}
              </ul>
              <p className="product__allergy">
                <strong>يحتوي على:</strong>{" "}
                {parts.map((p) => `${p.nameAr}: ${p.nutrition?.containsAr ?? ""}`).join(" ")}
              </p>
              <p>المكونات والقيم الغذائية الكاملة لكل نكهة في صفحتها.</p>
            </>
          )}

          {!product.custom && (
            <>
              <h2 className="product__subhead">طازجة، ومكانها الثلاجة</h2>
              <p>لا تحتوي على سكر مضاف ولا على مواد حافظة، لذلك نحفظها بالتبريد.</p>
            </>
          )}
        </div>
      </section>

      <section className="section others">
        <h2>نكهات أخرى</h2>
        <div className="others__grid">
          {others.map((p) => (
            <Listed key={p.slug} slug={p.slug}>
              <Link href={`/products/${p.slug}`} className="others__item">
                <JarLabel product={p} />
                <span>{p.nameAr}</span>
              </Link>
            </Listed>
          ))}
        </div>
      </section>
    </>
  );
}
