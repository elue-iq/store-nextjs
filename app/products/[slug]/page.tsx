import type { Metadata } from "next";
import { Listed, ProductPrice } from "@/components/ProductPrice";
import Image from "next/image";
import { ProductGallery } from "@/components/ProductGallery";
import Link from "next/link";
import { notFound } from "next/navigation";
import { descriptionLines, getProduct, hasKcal, kcalText, kcalUnitAr, kcalUnitEn, products, sameLine, type Product } from "@/lib/products";
import { formatIQD, siteUrl } from "@/lib/site";
import { JarLabel } from "@/components/JarLabel";
import { containsText } from "@/lib/care";
import { ProductBuyBox } from "@/components/AddToCart";
import { CareNote, ProductSeen } from "@/components/CareNote";
import { PixelViewContent } from "@/components/MetaPixel";
import { loadCatalog, tryLoadCatalog } from "@/lib/catalog-server";

// Everything on this page is what /admin «المنتجات» holds for the product; rebuilt at most every 30 s.
export const revalidate = 30;

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  await tryLoadCatalog();
  return products.map((p) => ({ slug: p.slug }));
}

// Products added on /admin after the build get their page on first visit.
export const dynamicParams = true;

const choc = (p: Product) => p.line === "chocolate";
const unitWord = (p: Product) => (choc(p) ? "للعبوة" : "للعلبة");
const absolute = (src: string) => (src.startsWith("http") ? src : `${siteUrl()}${src}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  await loadCatalog();
  const product = getProduct(slug);
  if (!product) return {};
  const title = choc(product) ? product.nameEn : `${product.nameEn} Truffles`;
  const description = [
    product.taste ? `${product.nameAr}: ${product.taste}.` : `${product.nameAr}.`,
    hasKcal(product) ? `${kcalText(product)} ${kcalUnitAr(product)}.` : "",
    `${formatIQD(product.price)} ${unitWord(product)}.`,
  ]
    .filter(Boolean)
    .join(" ");
  const images = product.image ? [{ url: absolute(product.image), width: 1400, height: 1400, alt: `ÉLUE ${product.nameEn}` }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: { title: `ÉLUE ${title}`, description, url: `/products/${product.slug}`, siteName: "ÉLUE", type: "website", locale: "ar_IQ", images },
    twitter: { card: "summary_large_image", images: product.image ? [absolute(product.image)] : undefined },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  await loadCatalog();
  const product = getProduct(slug);
  if (!product) notFound();

  const others = sameLine(product);
  const lines = descriptionLines(product.description);
  const contains = containsText(product);
  const label = product.nutritionPhoto;

  // Product details for Google (price, photo).
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `ÉLUE ${product.nameEn}`,
    alternateName: product.nameAr,
    image: product.image ? absolute(product.image) : undefined,
    description: [product.taste, hasKcal(product) ? `${kcalText(product)} kcal ${kcalUnitEn(product)}` : ""].filter(Boolean).join(". "),
    brand: { "@type": "Brand", name: "ÉLUE" },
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
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className="product">
        <div className="product__visual">
          <ProductGallery
            photo={<JarLabel product={product} size="large" preload />}
            photos={product.images.slice(1).map((src, i) => ({ src, alt: `ÉLUE ${product.nameEn} ${i + 2}` }))}
            labels={label ? [{ image: label, alt: `القيم الغذائية: ${product.nameAr}`, href: "#nutrition" }] : []}
          />
        </div>
        <div className="product__info">
          <Link href={choc(product) ? "/#chocolate" : "/#flavors"} className="back-link">
            {choc(product) ? "كل الشوكولاتة" : "كل النكهات"}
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
          {product.size && <p className="product__pack">{product.size}</p>}
          <ProductPrice slug={product.slug} suffix={` ${unitWord(product)}`} className="product__price" />
          <PixelViewContent slug={product.slug} />
          <ProductSeen slug={product.slug} />
          <CareNote slug={product.slug} />
          <ProductBuyBox slug={product.slug} />

          {(lines.length > 0 || product.points.length > 0) && (
            <>
              <h2 className="product__subhead">ما الذي يميّزها؟</h2>
              {lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {product.points.length > 0 && (
                <ul className="product__points">
                  {product.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {product.ingredients && (
            <>
              <h2 className="product__subhead">المكونات</h2>
              <p style={{ whiteSpace: "pre-line" }}>{product.ingredients}</p>
            </>
          )}
          {contains && (
            <p className="product__allergy">
              <strong>يحتوي على:</strong> {contains}.
            </p>
          )}

          {label && (
            <>
              <h2 className="product__subhead" id="nutrition">
                القيم الغذائية
              </h2>
              <figure className="product__label">
                <Image
                  src={label}
                  alt={`القيم الغذائية: ${product.nameAr}`}
                  width={1000}
                  height={1400}
                  sizes="(max-width: 700px) 100vw, 480px"
                  style={{ height: "auto" }}
                />
              </figure>
            </>
          )}
        </div>
      </section>

      {others.length > 0 && (
        <section className="section others">
          <h2>{choc(product) ? "شوكولاتة أخرى" : "نكهات أخرى"}</h2>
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
