// The rows of a nutrition facts table, the same on the website (/nutrition/<slug>) and in the app.
// A sub-row belongs to the row above it («منها مشبعة» under «الدهون»).

import type { Product } from "./products";

export type FactRow = { label: string; value: string; unit: string; sub?: boolean };

// A truffle: per serving (3 pieces), from the printed label.
export function truffleFacts(p: Product): FactRow[] {
  const n = p.nutrition;
  if (!n) return [];
  const g = (v: number) => (v === 0 || !Number.isInteger(v) ? String(v) : v.toFixed(1));
  return [
    { label: "الدهون", value: g(n.fatG), unit: "غ" },
    { label: "منها مشبعة", value: g(n.satFatG), unit: "غ", sub: true },
    { label: "الكربوهيدرات", value: g(n.carbG), unit: "غ" },
    { label: "الألياف", value: g(n.fibreG), unit: "غ", sub: true },
    { label: "السكريات", value: g(n.sugarsG), unit: "غ", sub: true },
    { label: "سكر مضاف", value: g(n.addedSugarsG), unit: "غ", sub: true },
    { label: "مالتيتول", value: g(n.maltitolG), unit: "غ", sub: true },
    { label: "البروتين", value: g(n.proteinG), unit: "غ" },
    { label: "الصوديوم", value: String(n.sodiumMg), unit: "ملغ" },
  ];
}

// A chocolate: per 100 g (label rounding: one decimal under 10, whole numbers above).
export function chocolateFacts(p: Product): FactRow[] {
  const l = p.chocLabel;
  if (!l) return [];
  const a = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)));
  const x = l.per100;
  return [
    { label: "الدهون", value: a(x.fatG), unit: "غ" },
    { label: "منها مشبعة", value: a(x.satFatG), unit: "غ", sub: true },
    { label: "الكربوهيدرات", value: a(x.carbG), unit: "غ" },
    { label: "الألياف", value: a(x.fibreG), unit: "غ", sub: true },
    { label: "السكريات", value: a(x.sugarsG), unit: "غ", sub: true },
    { label: "البروتين", value: a(x.proteinG), unit: "غ" },
    { label: "الصوديوم", value: String(Math.round(x.sodiumMg)), unit: "ملغ" },
  ];
}
