"use client";

import { useEffect } from "react";
import { useCustomer } from "./CustomerProvider";
import { getProduct, isMix, mixParts } from "@/lib/products";
import { carbsPerPiece, careWarning, warningText } from "@/lib/care";
import { track } from "@/lib/track";

const fmt = (g: number) => g.toLocaleString("ar-IQ", { maximumFractionDigits: 1 });

// For a customer who told us about an allergy or diabetes: what this product means for them.
// Warnings only (from the approved label); never a claim that it suits them.
export function CareNote({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const { care } = useCustomer();
  const p = getProduct(slug);
  if (!p || !care) return null;
  const w = careWarning(p, care);
  const text = warningText(w);
  const strong = w.contains.length > 0;
  // Diabetes: the carbohydrates and sugars of one piece, as on the label (product page only).
  const carbs = care.diabetes && !compact ? (isMix(p) ? mixParts(p).map((x) => ({ x, c: carbsPerPiece(x) })) : [{ x: p, c: carbsPerPiece(p) }]) : [];
  if (!text && !carbs.some((r) => r.c)) return null;
  return (
    <div className={compact ? "care-note care-note--compact" : "care-note"}>
      {text && <p className={strong ? "care-note__warn" : "care-note__soft"}>{strong ? `⚠️ ${text}` : text}</p>}
      {carbs.map(({ x, c }) =>
        c ? (
          <p key={x.slug} className="care-note__carbs">
            {carbs.length > 1 ? `${x.nameAr}: ` : "للحبة: "}كاربوهيدرات {fmt(c.carbG)} غ · سكريات {fmt(c.sugarsG)} غ
          </p>
        ) : null,
      )}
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
