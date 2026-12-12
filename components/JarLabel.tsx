import Image from "next/image";
import { hasKcal, kcalText, kcalUnitEn, type Product } from "@/lib/products";
import { Logo } from "./Logo";

// Product visual.
// With a photo: just the photo, clean.
// Without a photo: a drawn version of the printed jar label, so the site never shows an empty box.

export function JarLabel({
  product,
  size = "card",
  preload = false,
}: {
  product: Product;
  size?: "card" | "large";
  preload?: boolean;
}) {
  // The chocolate line has no jar and no truffle claims: a plain tile with its name and calories.
  if (product.line === "chocolate" && !product.image) return <ChocTile product={product} size={size} />;
  const band = (
    <div className="jar-label__band" dir="ltr">
      {hasKcal(product) && (
        <span className="jar-label__kcal">
          <strong>{kcalText(product)} kcal</strong> <span>{kcalUnitEn(product)}</span>
        </span>
      )}
      {!product.custom && <span className="jar-label__sugar">No added sugar</span>}
    </div>
  );

  if (product.image) {
    return (
      <div
        className={`jar-photo jar-photo--${size}`}
        style={{ "--band": product.band } as React.CSSProperties}
      >
        <div className="jar-photo__frame">
          <Image
            src={product.image}
            alt={`ÉLUE ${product.nameEn} truffles jar`}
            fill
            sizes={size === "large" ? "(max-width: 900px) 100vw, 50vw" : "(max-width: 900px) 50vw, 25vw"}
            className="jar-photo__img"
            priority={preload}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`jar-label jar-label--${size}`} style={{ "--band": product.band } as React.CSSProperties}>
      <div className="jar-label__panel">
        <div className="jar-label__print" dir="ltr" aria-hidden="true">
          <Logo className="jar-label__logo" />
          <span className="jar-label__line">Chocolate truffles</span>
          <span className="jar-label__flavor">{product.nameEn}</span>
        </div>
      </div>
      {band}
    </div>
  );
}

function ChocTile({ product, size }: { product: Product; size: "card" | "large" }) {
  return (
    <div className={`choc-tile choc-tile--${size}`} style={{ "--band": product.band } as React.CSSProperties}>
      <span className="choc-tile__brand" dir="ltr">
        ÉLUE
      </span>
      <span className="choc-tile__name">{product.nameAr}</span>
      <span className="choc-tile__kcal" dir="ltr">
        <strong>{kcalText(product)}</strong> kcal / 10 g
      </span>
    </div>
  );
}
