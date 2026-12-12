"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

// The product page's picture: swipe from the photo to the nutrition label (like an Instagram
// carousel). The label slide shows the top of the label (calories and the main values) at a size
// people can read; a tap goes to the full label further down the page.

export type GalleryLabel = {
  image: string; // /products/nutrition/<slug>.png
  alt: string;
  href: string; // where a tap goes: the full label on this page, or the flavor's own page
  name?: string; // a mixed jar: which flavor this label is (shown on the button)
};

const HINT_KEY = "elue.galleryHint";

// More photos of the product (set on /admin), shown after the main one.
export type GalleryPhoto = { src: string; alt: string };

export function ProductGallery({ photo, photos = [], labels }: { photo: React.ReactNode; photos?: GalleryPhoto[]; labels: GalleryLabel[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [hint, setHint] = useState(false);
  const count = 1 + photos.length + labels.length;

  // Show once per phone that the picture swipes: the next slide peeks in and back.
  useEffect(() => {
    if (count === 1) return;
    try {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      if (localStorage.getItem(HINT_KEY)) return;
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      return;
    }
    setHint(true);
    const t = window.setTimeout(() => setHint(false), 2200);
    return () => window.clearTimeout(t);
  }, [count]);

  function onScroll() {
    const el = track.current;
    if (!el || !el.clientWidth) return;
    // RTL scrolls to negative values; Math.abs covers both directions.
    const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
    if (i !== index) setIndex(Math.min(Math.max(i, 0), count - 1));
  }

  function go(i: number) {
    const slide = track.current?.children[i] as HTMLElement | undefined;
    slide?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  }

  if (count === 1) return <>{photo}</>;

  return (
    <div className={`gallery${hint ? " gallery--hint" : ""}`}>
      <div
        ref={track}
        className="gallery__track"
        onScroll={onScroll}
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label="صورة المنتج وقيمه الغذائية"
      >
        <div className="gallery__slide" aria-label={`1 من ${count}`}>
          {photo}
        </div>
        {photos.map((ph, i) => (
          <div className="gallery__slide" key={ph.src} aria-label={`${i + 2} من ${count}`}>
            <div className="jar-photo jar-photo--large">
              <div className="jar-photo__frame">
                <Image src={ph.src} alt={ph.alt} fill sizes="(max-width: 900px) 100vw, 50vw" className="jar-photo__img" />
              </div>
            </div>
          </div>
        ))}
        {labels.map((l, i) => (
          <div className="gallery__slide" key={l.image} aria-label={`${i + 2 + photos.length} من ${count}`}>
            <a href={l.href} className="gallery__label">
              <Image
                src={l.image}
                alt={l.alt}
                fill
                sizes="(max-width: 900px) 100vw, 50vw"
                className="gallery__label-img"
              />
              {/* A mixed jar: the flavor's name, and a tap opens that flavor's page. */}
              <span className="gallery__more">{l.name ? `${l.name} ←` : "القيم كاملة ↓"}</span>
            </a>
          </div>
        ))}
      </div>
      <div className="gallery__dots">
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            type="button"
            className={`gallery__dot${i === index ? " is-on" : ""}`}
            aria-label={
              i === 0 ? "الصورة" : i <= photos.length ? `صورة ${i + 1}` : labels[i - 1 - photos.length].name ? `القيم الغذائية: ${labels[i - 1 - photos.length].name}` : "القيم الغذائية"
            }
            aria-current={i === index}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  );
}
