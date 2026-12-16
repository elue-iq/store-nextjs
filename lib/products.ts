// The product list. Everything about a product comes from /admin «المنتجات» (the ProductSetting
// rows): names, price, line, photos, description and points, calories, ingredients, allergens,
// nutrition-facts photo, size, colour, «قريباً». Nothing about a product is written in code, so a
// change on /admin shows on the website and in the app without a new release.
//
// The slug is the product's permanent id (orders, coupons, gifts, reports, Eatix and the delivery
// companies use it): it never changes, and a product is only ever hidden, never deleted.
// applyCatalog() is called with the rows wherever they are read (website, app, server functions),
// so `products`, `truffles`, `chocolates` and getProduct() always give the current list.

import type { Allergen } from "./care";

export type ProductSlug = string;

// A product line: the truffles (the jars) or the chocolate line.
export type ProductLine = "truffle" | "chocolate";

// What the calorie number is for: one piece, 10 g or 100 g.
export type KcalPer = "piece" | "10g" | "100g";

export type Product = {
  slug: ProductSlug;
  line: ProductLine;
  nameAr: string;
  nameEn: string;
  price: number; // IQD
  // Shown with «قريباً» and can't be ordered yet.
  comingSoon: boolean;
  image: string | null; // the main photo (images[0])
  images: string[];
  // The description as written on /admin; its first line is the short taste line (`taste`).
  description: string;
  taste: string;
  points: string[]; // the bullet points under the description
  kcal: string | null; // «38», or a range «28–45»; null = not calculated (no number, no claim)
  kcalPer: KcalPer;
  // Carbohydrates and sugars in grams for the same amount as `kcal` (for customers with diabetes).
  carbs: number | null;
  sugars: number | null;
  size: string | null; // e.g. «العبوة ≈ 92 غ»
  nutritionPhoto: string | null;
  ingredients: string | null;
  allergens: Allergen[]; // what it contains, for the allergy warnings (lib/care.ts)
  band: string; // the tile colour when there's no photo
};

// One ProductSetting row as read from the database.
export type CatalogRow = {
  slug: string;
  nameAr?: string | null;
  nameEn?: string | null;
  price?: number | null;
  line?: string | null;
  images?: (string | null)[] | null;
  description?: string | null;
  points?: (string | null)[] | null;
  kcal?: string | null;
  kcalPer?: string | null;
  carbs?: number | null;
  sugars?: number | null;
  size?: string | null;
  nutritionImage?: string | null;
  ingredients?: string | null;
  allergens?: (string | null)[] | null;
  color?: string | null;
  comingSoon?: boolean | null;
  sort?: number | null;
  createdAt?: string | null;
};

// Every field of a row, for the GraphQL reads (website server, app).
export const CATALOG_FIELDS =
  "slug available hidden discount nameAr nameEn price line images description points kcal kcalPer carbs sugars size nutritionImage ingredients allergens color comingSoon sort createdAt";

export const products: Product[] = [];
export const truffles: Product[] = [];
export const chocolates: Product[] = [];

export const ALLERGENS: Allergen[] = ["milk", "soy", "treenuts", "peanuts", "coconut", "gluten"];
const DEFAULT_BAND: Record<ProductLine, string> = { truffle: "#8A5A4A", chocolate: "#5F4A3A" };

const text = (v: string | null | undefined) => (typeof v === "string" && v.trim() ? v.trim() : null);
const list = (v: (string | null)[] | null | undefined) =>
  (v ?? []).map((x) => (typeof x === "string" ? x.trim() : "")).filter((x) => x.length > 0);
const grams = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const isColor = (v: string | null) => (v && /^#[0-9a-f]{3,8}$/i.test(v) ? v : null);

// The calorie text as typed on /admin: digits, or a range with a dash («28-45» → «28–45»).
export function cleanKcal(v: string | null | undefined): string | null {
  const t = (v ?? "").replace(/\s+/g, "").replace(/[-‐-―−]/g, "–");
  return /^\d+(\.\d+)?(–\d+(\.\d+)?)?$/.test(t) ? t : null;
}

// A product from its row. A row without an Arabic name or a price isn't a product the shop can
// show (it still appears on /admin, where it can be completed): `lenient` builds it anyway.
export function productFromRow(r: CatalogRow, lenient = false): Product | null {
  const nameAr = text(r.nameAr);
  const price = Number.isInteger(r.price) && (r.price as number) > 0 ? (r.price as number) : 0;
  if (!lenient && (!nameAr || !price)) return null;
  const line: ProductLine = r.line === "chocolate" ? "chocolate" : "truffle";
  const images = list(r.images);
  const description = (r.description ?? "").trim();
  const allergens = list(r.allergens).filter((a): a is Allergen => (ALLERGENS as string[]).includes(a));
  return {
    slug: r.slug,
    line,
    nameAr: nameAr ?? r.slug,
    nameEn: text(r.nameEn) ?? nameAr ?? r.slug,
    price,
    comingSoon: Boolean(r.comingSoon),
    image: images[0] ?? null,
    images,
    description,
    taste: descriptionLines(description)[0] ?? "",
    points: list(r.points),
    kcal: cleanKcal(r.kcal),
    kcalPer: r.kcalPer === "10g" || r.kcalPer === "100g" ? r.kcalPer : "piece",
    carbs: grams(r.carbs),
    sugars: grams(r.sugars),
    size: text(r.size),
    nutritionPhoto: text(r.nutritionImage),
    ingredients: text(r.ingredients),
    allergens: [...new Set(allergens)],
    band: isColor(text(r.color)) ?? DEFAULT_BAND[line],
  };
}

// The order on /admin and in the shop: the «الترتيب» number, then the oldest first.
export function sortRows<T extends Pick<CatalogRow, "sort" | "createdAt">>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => (a.sort ?? 1e9) - (b.sort ?? 1e9) || String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")),
  );
}

// Rebuilds the live list in place (the arrays keep their identity, so every import sees it).
export function applyCatalog(rows: CatalogRow[]): void {
  const next = sortRows(rows.filter((r) => r && r.slug))
    .map((r) => productFromRow(r))
    .filter((p): p is Product => p !== null);
  products.splice(0, products.length, ...next);
  truffles.splice(0, truffles.length, ...next.filter((p) => p.line === "truffle"));
  chocolates.splice(0, chocolates.length, ...next.filter((p) => p.line === "chocolate"));
}

// A new product's slug (its permanent id), from its English (or Arabic) name: unique, never reused.
export function newSlug(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "item";
  let slug = base;
  for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

export function getProduct(slug: string): Product | undefined {
  return products.find((p) => p.slug === slug);
}

export const lineOf = (p: Product): ProductLine => p.line;
// Products the same line as this one (the «others» on a product page).
export const sameLine = (p: Product) => products.filter((x) => x.slug !== p.slug && x.line === p.line);

// The description's lines (empty lines dropped). The first is the short taste line.
export function descriptionLines(description: string | null | undefined): string[] {
  return (description ?? "")
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
}

// ---- Calories, exactly as set on /admin ---------------------------------------------------------

export const kcalText = (p: Product): string => p.kcal ?? "";
// False while a product's calories aren't set: no number and no calorie claim.
export const hasKcal = (p: Product) => p.kcal !== null;
const isRange = (p: Product) => (p.kcal ?? "").includes("–");

// After «38 kcal» on a tile: nothing for a piece, «/10g» or «/100g».
export const kcalShort = (p: Product) => (p.kcalPer === "piece" ? "" : `/${p.kcalPer}`);

// The words under the number.
export function kcalUnitAr(p: Product): string {
  if (p.kcalPer === "10g") return isRange(p) ? "سعرة لكل 10 غ حسب النكهة" : "سعرة لكل 10 غ";
  if (p.kcalPer === "100g") return isRange(p) ? "سعرة لكل 100 غ حسب النكهة" : "سعرة لكل 100 غ";
  return isRange(p) ? "سعرات القطعة حسب النكهة" : "متوسط سعرات القطعة";
}
export function kcalUnitEn(p: Product): string {
  if (p.kcalPer === "10g") return "per 10 g";
  if (p.kcalPer === "100g") return "per 100 g";
  return isRange(p) ? "per piece, by flavor" : "average piece";
}
// «للحبة» / «لكل 10 غ»: the amount the carbohydrates and sugars are for.
export const amountAr = (p: Product) => (p.kcalPer === "piece" ? "للحبة" : p.kcalPer === "10g" ? "لكل 10 غ" : "لكل 100 غ");

// Has a page on /nutrition: calories, a nutrition-facts photo or ingredients set on /admin.
export const hasFacts = (p: Product) => Boolean(p.kcal || p.nutritionPhoto || p.ingredients);
