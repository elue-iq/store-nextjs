// Care profile: what a customer told us about allergies and diabetes, so the shop warns them
// about any product that doesn't suit them, and the team sees it on every order.
//
// What each product contains is set on /admin «المنتجات» («يحتوي على», from its approved
// nutrition label). Nothing here claims a product is suitable for anyone:
// we only warn. Health answers are optional, the customer can change or clear them at any
// time, only they and the team can see them, and they are never sent to Meta or any ad tool.

import { getProduct, type Product } from "./products";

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
export const ALLERGEN_WORD: Record<Allergen, string> = {
  treenuts: "مكسرات",
  peanuts: "فول سوداني",
  milk: "حليب",
  soy: "صويا",
  coconut: "جوز الهند",
  gluten: "غلوتين",
};

// No «may contain traces»: a product contains an allergen or it doesn't (Sadeq, 5 Dec 2026).
export const MAY_CONTAIN_TRACES: Allergen[] = [];

export type Care = { allergies: Allergen[]; diabetes: boolean; answeredAt: string | null };
export const NO_CARE: Care = { allergies: [], diabetes: false, answeredAt: null };

export function cleanCare(raw: { allergies?: (string | null)[] | null; diabetes?: boolean | null }): Omit<Care, "answeredAt"> {
  const allowed = new Set<string>(CARE_KEYS.filter((k) => k !== "diabetes"));
  const allergies = [...new Set((raw.allergies ?? []).map((a) => String(a ?? "")).filter((a) => allowed.has(a)))] as Allergen[];
  return { allergies, diabetes: Boolean(raw.diabetes) };
}

export const hasCare = (c: Care | null | undefined) => Boolean(c && (c.allergies.length || c.diabetes));

// «يحتوي على» as words: «حليب، صويا» ("" when nothing is set).
export const containsText = (p: Product) => p.allergens.map((a) => ALLERGEN_WORD[a]).join("، ");

// The allergy note under a list of products: what all of them contain, then what only some do.
// «تحتوي جميع النكهات على الصويا. جزر: حليب، مكسرات.»
export function allergyNote(list: Product[]): string {
  const withSome = list.filter((p) => p.allergens.length);
  if (!withSome.length) return "";
  const all = CARE_KEYS.filter((k): k is Allergen => k !== "diabetes" && list.every((p) => p.allergens.includes(k as Allergen)));
  const parts: string[] = [];
  if (all.length && list.length > 1) parts.push(`تحتوي جميع النكهات على ${all.map((a) => ALLERGEN_WORD[a]).join(" و")}.`);
  for (const p of withSome) {
    const own = p.allergens.filter((a) => list.length < 2 || !all.includes(a));
    if (own.length) parts.push(`${p.nameAr}: ${own.map((a) => ALLERGEN_WORD[a]).join("، ")}.`);
  }
  return parts.join(" ");
}

export type CareWarning = { contains: Allergen[]; traces: Allergen[] };

// What this customer should know about this product (empty lists = nothing to say).
// Gluten: no product has it, so a gluten answer never warns (and we never claim «gluten-free»).
// People say «مكسرات» for peanuts too, and many allergic to one avoid the other: either answer
// warns about both (peanut butter «تحتوي فول سوداني» for someone who chose «مكسرات»).
const NUT_FAMILY: Allergen[] = ["treenuts", "peanuts"];
function widen(allergies: Allergen[]): Allergen[] {
  return allergies.some((a) => NUT_FAMILY.includes(a)) ? [...new Set([...allergies, ...NUT_FAMILY])] : allergies;
}

export function careWarning(p: Product, care: Care | null | undefined): CareWarning {
  if (!care?.allergies.length) return { contains: [], traces: [] };
  const holds = new Set(p.allergens);
  const mine = widen(care.allergies);
  const contains = mine.filter((a) => holds.has(a));
  const traces = mine.filter((a) => !holds.has(a) && MAY_CONTAIN_TRACES.includes(a));
  return { contains, traces };
}

const join = (words: string[]) => words.join(" و");

export function warningText(w: CareWarning): string | null {
  if (w.contains.length) return `تحتوي ${join(w.contains.map((a) => ALLERGEN_WORD[a]))}`;
  // Traces of both kinds of nuts: one word is enough.
  const traces = NUT_FAMILY.every((a) => w.traces.includes(a)) ? [...w.traces.filter((a) => !NUT_FAMILY.includes(a)), "treenuts" as Allergen] : w.traces;
  if (traces.length) return `قد تحتوي آثار ${join(traces.map((a) => ALLERGEN_WORD[a]))}`;
  return null;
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
