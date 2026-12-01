// Care profile: what a customer told us about allergies and diabetes, so the shop warns them
// about any product that doesn't suit them, and the team sees it on every order.
//
// The facts about each product come from its approved nutrition label («Contains»), set in
// lib/products.ts (`allergens`). Nothing here claims a product is suitable for anyone:
// we only warn. Health answers are optional, the customer can change or clear them at any
// time, only they and the team can see them, and they are never sent to Meta or any ad tool.

import { getProduct, mixParts, type Product } from "./products";

export type Allergen = "treenuts" | "peanuts" | "milk" | "soy" | "coconut" | "gluten";
export type CareKey = Allergen | "diabetes";

export const CARE_KEYS: CareKey[] = ["treenuts", "peanuts", "milk", "soy", "coconut", "gluten", "diabetes"];

// What the customer taps (short words: people don't read).
export const CARE_LABEL: Record<CareKey, string> = {
  treenuts: "مكسرات",
  peanuts: "فول سوداني",
  milk: "حليب (لاكتوز)",
  soy: "صويا",
  coconut: "جوز الهند",
  gluten: "غلوتين",
  diabetes: "سكري",
};

// The word used in a warning: «تحتوي حليب».
const ALLERGEN_WORD: Record<Allergen, string> = {
  treenuts: "مكسرات",
  peanuts: "فول سوداني",
  milk: "حليب",
  soy: "صويا",
  coconut: "جوز الهند",
  gluten: "غلوتين",
};

// Made in the same kitchen as the nut flavors, so a flavor without nuts may still carry traces.
// CONFIRM with the team: if the nut flavors are made on separate tools, empty this list.
export const MAY_CONTAIN_TRACES: Allergen[] = ["treenuts", "peanuts"];

export type Care = { allergies: Allergen[]; diabetes: boolean; answeredAt: string | null };
export const NO_CARE: Care = { allergies: [], diabetes: false, answeredAt: null };

export function cleanCare(raw: { allergies?: (string | null)[] | null; diabetes?: boolean | null }): Omit<Care, "answeredAt"> {
  const allowed = new Set<string>(CARE_KEYS.filter((k) => k !== "diabetes"));
  const allergies = [...new Set((raw.allergies ?? []).map((a) => String(a ?? "")).filter((a) => allowed.has(a)))] as Allergen[];
  return { allergies, diabetes: Boolean(raw.diabetes) };
}

export const hasCare = (c: Care | null | undefined) => Boolean(c && (c.allergies.length || c.diabetes));

// Everything a product holds (a mixed jar: all the flavors inside it).
export function productAllergens(p: Product): Allergen[] {
  const parts = mixParts(p);
  const list = parts.length ? parts.flatMap((x) => x.allergens) : p.allergens;
  return [...new Set(list)];
}

export type CareWarning = { contains: Allergen[]; traces: Allergen[] };

// What this customer should know about this product (empty lists = nothing to say).
// Gluten: no product has it, so a gluten answer never warns (and we never claim «gluten-free»).
export function careWarning(p: Product, care: Care | null | undefined): CareWarning {
  if (!care?.allergies.length) return { contains: [], traces: [] };
  const holds = new Set(productAllergens(p));
  const contains = care.allergies.filter((a) => holds.has(a));
  const traces = care.allergies.filter((a) => !holds.has(a) && MAY_CONTAIN_TRACES.includes(a));
  return { contains, traces };
}

const join = (words: string[]) => words.join(" و");

export function warningText(w: CareWarning): string | null {
  if (w.contains.length) return `تحتوي ${join(w.contains.map((a) => ALLERGEN_WORD[a]))}`;
  if (w.traces.length) return `قد تحتوي آثار ${join(w.traces.map((a) => ALLERGEN_WORD[a]))}`;
  return null;
}

// Carbohydrates and sugars of one average piece, from the label (for a customer with diabetes).
// null for a mixed jar (each flavor differs) or a flavor without a label.
export function carbsPerPiece(p: Product): { carbG: number; sugarsG: number } | null {
  const n = p.nutrition;
  if (!n || !n.servingG) return null;
  const f = n.pieceG / n.servingG;
  const r = (x: number) => Math.round(x * f * 10) / 10;
  return { carbG: r(n.carbG), sugarsG: r(n.sugarsG) };
}

// One line for the team (order, Telegram, admin): «حليب، مكسرات · سكري».
export function careSummary(c: { allergies?: (string | null)[] | null; diabetes?: boolean | null } | null | undefined): string {
  if (!c) return "";
  const clean = cleanCare(c);
  const words = clean.allergies.map((a) => ALLERGEN_WORD[a]);
  if (clean.diabetes) words.push("سكري");
  return words.join("، ");
}

// The products in a cart that conflict with the customer's answers, for the checkout warning
// and the team's order message: «الجزر: تحتوي حليب».
export function cartConflicts(slugs: string[], care: Care | null | undefined): { slug: string; nameAr: string; text: string; strong: boolean }[] {
  const out: { slug: string; nameAr: string; text: string; strong: boolean }[] = [];
  for (const slug of [...new Set(slugs)]) {
    const p = getProduct(slug);
    if (!p) continue;
    const w = careWarning(p, care);
    const text = warningText(w);
    if (text) out.push({ slug, nameAr: p.nameAr, text, strong: w.contains.length > 0 });
  }
  return out;
}
