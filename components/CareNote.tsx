"use client";

import { useEffect } from "react";
import { useCustomer } from "./CustomerProvider";
import { getProduct, isMix, mixParts } from "@/lib/products";
import { carbsPerPiece, careWarning, warningText } from "@/lib/care";
import { track } from "@/lib/track";

const fmt = (g: number) => g.toLocaleString("en-US", { maximumFractionDigits: 1 });
const range = (xs: number[]) => {
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  return lo === hi ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`;
};

// For a customer who told us about an allergy or diabetes: what this product means for them.
// Warnings only (from the approved label); never a claim that it suits them.
export function CareNote({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const { care } = useCustomer();
  const p = getProduct(slug);
  if (!p || !care) return null;
  const w = careWarning(p, care);
  const text = warningText(w);
  const strong = w.contains.length > 0;
  // Diabetes: carbohydrates and sugars of one piece, as on the label (product page only).
  // A mixed jar: the range of its flavors.
  let carbs: string | null = null;
  if (care.diabetes && !compact && p.chocLabel) {
    // The chocolate line: per 10 g (no per-piece label).
    const c = p.chocLabel.per100;
    carbs = `لكل 10 غ: كاربوهيدرات ${fmt(c.carbG / 10)} غ · سكريات ${fmt(c.sugarsG / 10)} غ`;
  } else if (care.diabetes && !compact) {
    const per = (isMix(p) ? mixParts(p) : [p]).map(carbsPerPiece).filter((c): c is NonNullable<typeof c> => Boolean(c));
    if (per.length) {
      carbs = `للحبة${isMix(p) ? " حسب النكهة" : ""}: كاربوهيدرات ${range(per.map((c) => c.carbG))} غ · سكريات ${range(per.map((c) => c.sugarsG))} غ`;
    }
  }
  if (!text && !carbs) return null;
  return (
    <div className={compact ? "care-note care-note--compact" : "care-note"}>
      {text && <p className={strong ? "care-note__warn" : "care-note__soft"}>{strong ? `⚠️ ${text}` : text}</p>}
      {carbs && <p className="care-note__carbs">{carbs}</p>}
    </div>
  );
}

// A product page was opened (for the customer's activity).
export function ProductSeen({ slug }: { slug: string }) {
  useEffect(() => {
    track("view_product", { slug });
  }, [slug]);
  return null;
}
