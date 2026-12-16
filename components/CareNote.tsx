"use client";

import { useEffect } from "react";
import { useCustomer } from "./CustomerProvider";
import { amountAr, getProduct } from "@/lib/products";
import { careWarning, warningText } from "@/lib/care";
import { track } from "@/lib/track";

const fmt = (g: number) => g.toLocaleString("en-US", { maximumFractionDigits: 1 });

// For a customer who told us about an allergy or diabetes: what this product means for them.
// Warnings only (from what /admin says the product contains); never a claim that it suits them.
export function CareNote({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const { care } = useCustomer();
  const p = getProduct(slug);
  if (!p || !care) return null;
  const w = careWarning(p, care);
  const text = warningText(w);
  const strong = w.contains.length > 0;
  // Diabetes: carbohydrates and sugars as set on /admin (product page only).
  const carbs =
    care.diabetes && !compact && p.carbs != null && p.sugars != null
      ? `${amountAr(p)}: كاربوهيدرات ${fmt(p.carbs)} غ · سكريات ${fmt(p.sugars)} غ`
      : null;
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
