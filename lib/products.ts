// Product data. One object per flavor.
//
// Photos: put the file in /public/products/ and set `image`, e.g.
//   image: "/products/carrot.jpg"
// While `image` is null the site draws the jar label instead of a photo.
//
// kcal values come from the approved nutrition labels (see `nutrition`), per average piece.
// A mixed jar (`mixOf`) has no label of its own: its calories are the range of the flavors
// inside it, read from their labels (kcalText), and its page shows each flavor's allergens.

import type { Allergen } from "./care";

export type ProductSlug =
  | "dark-chocolate"
  | "carrot"
  | "hazelnut"
  | "peanut-butter"
  | "mix"
  // New truffle flavors (Sadeq, 11 Dec 2026): calories not calculated yet, so none shown.
  | "cardamom-raisin"
  | "milk-mango"
  | "cinnamon"
  // The chocolate line (5 Dec 2026): plain chocolate recipes, not the truffles.
  | "choc-dark"
  | "choc-dark-hazelnut"
  | "choc-dark-raisin-cardamom"
  | "choc-milk-mango-almond"
  | "choc-milk-sweet-sour"
  | "choc-mix"
  // Products added later on /admin «المنتجات» (ProductSetting rows with custom: true).
  | (string & {});

// A product line: the truffles (the jars) or the chocolate line.
export type ProductLine = "truffle" | "chocolate";

export type Product = {
  slug: ProductSlug;
  line?: ProductLine; // not set = truffle
  // Shown with «قريباً» and can't be ordered yet (no price yet).
  comingSoon?: boolean;
  // The chocolate line: grams in one pack (about; it varies by a few grams).
  packG?: number;
  // The chocolate line: calories per 10 g and per 100 g (from the recipe; no per-piece label).
  kcalPer10g?: number;
  kcalPer100g?: number;
  // The chocolate line's label (no per-piece serving): per 100 g, estimated from the recipe.
  chocLabel?: ChocLabel;
  nameEn: string;
  nameAr: string;
  kcalPerPiece: number | null; // null for a mixed jar: see kcalText
  // A mixed jar: the flavors whose pieces it holds.
  mixOf?: ProductSlug[];
  price: number; // IQD
  // Band colour from the printed label (slightly deepened so text on it stays readable).
  band: string;
  // First line of the product description: what it tastes like.
  taste: string;
  // Flavor-specific points. Shared points (no added sugar or fat, vegetables,
  // no preservatives, calculated calories) are added on the product page for every flavor.
  points: string[];
  // Main ingredients of this flavor, shown on the product page and in the
  // ingredients section. Names only, no quantities.
  ingredients: string[];
  // What the approved label says it contains («Contains»), for the care warnings (lib/care.ts).
  // A mixed jar: [] (its flavors' own lists are used).
  allergens: Allergen[];
  image: string | null;
  // Every photo, the main one first (set on /admin; code products: just `image`).
  images?: string[];
  // Written on /admin: the description (first line = the taste line), the nutrition-facts photo,
  // and the ingredients as free text.
  description?: string;
  nutritionPhoto?: string;
  ingredientsText?: string;
  // Added on /admin (not in this file).
  custom?: boolean;
  // The printed nutrition label (same numbers as the jar's label), shown on the product page.
  // null for a mixed jar (each flavor inside has its own).
  nutrition: Nutrition | null;
};

// From the approved nutrition labels. Values are estimated from the recipe;
// a serving is 3 pieces and pieces are not identical in weight (hence "average piece").
export type Nutrition = {
  image: string; // the label picture, /public/products/nutrition/<slug>.png
  servingG: number;
  pieceG: number;
  kcalServing: number;
  kcalPiece: number;
  fatG: number; // per serving
  satFatG: number;
  sodiumMg: number;
  carbG: number;
  fibreG: number;
  sugarsG: number;
  addedSugarsG: number;
  maltitolG: number;
  proteinG: number;
  // Full ingredient list as printed on the label (English + Arabic).
  ingredientsEn: string;
  ingredientsAr: string;
  containsEn: string;
  containsAr: string;
};

// The chocolate line's nutrition label: per 100 g, estimated from the recipe (calories from
// ÉLUE's ingredient table; the rest from USDA reference values for each ingredient: dark
// chocolate 45–59% cacao, milk chocolate, hazelnuts, almonds, raisins, dried mango). The label
// picture is /public/products/nutrition/<slug>.png (10 g and 100 g columns).
export type ChocLabel = {
  image: string;
  per100: { fatG: number; satFatG: number; sodiumMg: number; carbG: number; fibreG: number; sugarsG: number; proteinG: number };
  ingredientsEn: string;
  ingredientsAr: string;
  containsEn: string;
  containsAr: string;
};

const PRICE = 15000;
// The chocolate line: 6,000 IQD a pack of about 92 g (±3 g) (Sadeq, 5 Dec 2026).
const CHOC_PRICE = 6000;
const CHOC_PACK_G = 92;

const baseProducts: Product[] = [
  {
    slug: "dark-chocolate",
    nameEn: "Dark Chocolate",
    nameAr: "شوكولاتة داكنة",
    kcalPerPiece: 38,
    price: PRICE,
    band: "#2E2926",
    // CONFIRM: wording written to match the peanut butter description.
    taste: "طعم الشوكولاتة الداكنة الغني بقوام كريمي",
    // CONFIRM: add this flavor's own points (chocolate origin, cocoa, fats).
    points: [],
    // CONFIRM: taken from the peanut butter description (Belgian chocolate, Dutch cocoa).
    ingredients: ["خضار", "شوكولاتة بلجيكية داكنة", "كاكاو هولندي خام", "بدائل سكر إسبانية المنشأ"],
    allergens: ["soy"],
    image: "/products/dark-chocolate.jpg",
    nutrition: {
      image: "/products/nutrition/dark-chocolate.png",
      servingG: 37.5,
      pieceG: 12.5,
      kcalServing: 115,
      kcalPiece: 38,
      fatG: 6.9,
      satFatG: 3.8,
      sodiumMg: 11,
      carbG: 15.6,
      fibreG: 2.9,
      sugarsG: 0.9,
      addedSugarsG: 0,
      maltitolG: 3.1,
      proteinG: 2.7,
      ingredientsEn: "Chickpeas, dark chocolate, glycerin, raw cacao powder, coffee, ground vanilla, salt, stevia.",
      ingredientsAr: "حمص، شوكولاتة داكنة، غليسيرين، مسحوق كاكاو خام، قهوة، فانيلا مطحونة، ملح، ستيفيا.",
      containsEn: "Soy.",
      containsAr: "صويا.",
    },
  },
  {
    slug: "carrot",
    nameEn: "Carrot",
    nameAr: "جزر",
    kcalPerPiece: 28,
    price: PRICE,
    band: "#9A513C",
    // CONFIRM: the original line was cut off on the old store after "مع لذة ط...".
    taste: "طعم الشوكولاتة البيضاء المميز مع لذة الجزر",
    // CONFIRM: add this flavor's own points.
    points: [],
    // CONFIRM: white chocolate comes from the old store description; confirm the rest.
    ingredients: ["خضار", "جزر", "شوكولاتة بيضاء", "بدائل سكر إسبانية المنشأ"],
    allergens: ["milk", "soy", "treenuts", "coconut"],
    image: "/products/carrot.jpg",
    nutrition: {
      image: "/products/nutrition/carrot.png",
      servingG: 33,
      pieceG: 11,
      kcalServing: 83,
      kcalPiece: 28,
      fatG: 3.9,
      satFatG: 1.8,
      sodiumMg: 69,
      carbG: 11.2,
      fibreG: 3.0,
      sugarsG: 4.7,
      addedSugarsG: 0,
      maltitolG: 1.1,
      proteinG: 1.9,
      ingredientsEn: "Carrot, white chocolate, coconut flour, walnut, rice flour, cardamom, coconut flavouring, ground vanilla, stevia, cinnamon, salt.",
      ingredientsAr: "جزر، شوكولاتة بيضاء، طحين جوز الهند، جوز، طحين رز، هيل، نكهة جوز الهند، فانيلا مطحونة، ستيفيا، قرفة، ملح.",
      containsEn: "Milk, soy, tree nuts (walnut), coconut.",
      containsAr: "حليب، صويا، مكسرات (جوز)، جوز الهند.",
    },
  },
  {
    slug: "hazelnut",
    nameEn: "Hazelnut",
    nameAr: "شوكولاتة داكنة بالبندق",
    kcalPerPiece: 45,
    price: PRICE,
    band: "#8A5C35",
    // CONFIRM: wording written to match the peanut butter description.
    taste: "طعم الشوكولاتة الداكنة المميز مع لذة البندق",
    // CONFIRM: add this flavor's own points.
    points: [],
    // CONFIRM: based on the peanut butter description with hazelnut in place of peanut.
    ingredients: ["خضار", "شوكولاتة بلجيكية داكنة", "بندق", "كاكاو هولندي خام", "بدائل سكر إسبانية المنشأ"],
    allergens: ["soy", "treenuts"],
    image: "/products/hazelnut.jpg",
    nutrition: {
      image: "/products/nutrition/hazelnut.png",
      servingG: 40.8,
      pieceG: 13.6,
      kcalServing: 135,
      kcalPiece: 45,
      fatG: 8.9,
      satFatG: 4.0,
      sodiumMg: 11,
      carbG: 16.1,
      fibreG: 3.2,
      sugarsG: 1.1,
      addedSugarsG: 0,
      maltitolG: 3.1,
      proteinG: 3.2,
      ingredientsEn: "Chickpeas, dark chocolate, glycerin, hazelnuts, raw cacao powder, coffee, ground vanilla, salt, stevia.",
      ingredientsAr: "حمص، شوكولاتة داكنة، غليسيرين، بندق، مسحوق كاكاو خام، قهوة، فانيلا مطحونة، ملح، ستيفيا.",
      containsEn: "Soy, tree nuts (hazelnut).",
      containsAr: "صويا، مكسرات (بندق).",
    },
  },
  {
    slug: "peanut-butter",
    nameEn: "Peanut Butter",
    nameAr: "شوكولاتة داكنة بالفول السوداني",
    kcalPerPiece: 44,
    price: PRICE,
    band: "#7A6736",
    taste: "طعم الشوكولاتة الداكنة المميز مع لذة الفول السوداني المملّح",
    points: [
      "خالية من الزيوت المهدرجة",
      "شوكولاتة بلجيكية داكنة بلا سكر مضاف",
      "كاكاو هولندي خام",
      "بدائل سكر إسبانية المنشأ",
    ],
    ingredients: ["خضار", "شوكولاتة بلجيكية داكنة", "فول سوداني مملّح", "كاكاو هولندي خام", "بدائل سكر إسبانية المنشأ"],
    allergens: ["soy", "peanuts"],
    image: "/products/peanut-butter.jpg",
    nutrition: {
      image: "/products/nutrition/peanut-butter.png",
      servingG: 40.7,
      pieceG: 13.6,
      kcalServing: 132,
      kcalPiece: 44,
      fatG: 8.5,
      satFatG: 4.1,
      sodiumMg: 11,
      carbG: 16.1,
      fibreG: 3.1,
      sugarsG: 1.1,
      addedSugarsG: 0,
      maltitolG: 3.1,
      proteinG: 3.5,
      ingredientsEn: "Chickpeas, dark chocolate, glycerin, peanuts, raw cacao powder, coffee, ground vanilla, salt, stevia.",
      ingredientsAr: "حمص، شوكولاتة داكنة، غليسيرين، فول سوداني، مسحوق كاكاو خام، قهوة، فانيلا مطحونة، ملح، ستيفيا.",
      containsEn: "Soy, peanuts.",
      containsAr: "صويا، فول سوداني.",
    },
  },
  // ---- New truffle flavors (Sadeq, 11 Dec 2026) ------------------------------------------
  // Calories and nutrition not calculated yet: kcalPerPiece and nutrition stay null, so no
  // number, label or calorie claim is shown for them (hasKcal). Fill both in once calculated.
  // CONFIRM: allergens (assumed: dark chocolate = soy; milk chocolate = milk, soy), photos.
  {
    slug: "cardamom-raisin",
    nameEn: "Cardamom & Raisin",
    nameAr: "شوكولاتة داكنة بالهيل والزبيب",
    kcalPerPiece: null,
    price: PRICE,
    band: "#6B5A45",
    taste: "طعم الشوكولاتة الداكنة مع الهيل والزبيب",
    points: [],
    ingredients: ["شوكولاتة داكنة", "هيل", "زبيب"],
    allergens: ["soy"],
    image: null,
    nutrition: null,
  },
  {
    slug: "milk-mango",
    nameEn: "Milk Chocolate Mango",
    nameAr: "شوكولاتة بالحليب بالمانجو",
    kcalPerPiece: null,
    price: PRICE,
    band: "#9A6A2E",
    taste: "طعم الشوكولاتة بالحليب مع المانجو",
    points: [],
    ingredients: ["شوكولاتة بالحليب", "مانجو"],
    allergens: ["milk", "soy"],
    image: null,
    nutrition: null,
  },
  {
    slug: "cinnamon",
    nameEn: "Cinnamon",
    nameAr: "شوكولاتة داكنة بالقرفة",
    kcalPerPiece: null,
    price: PRICE,
    band: "#874A32",
    taste: "طعم الشوكولاتة الداكنة مع القرفة",
    points: [],
    ingredients: ["شوكولاتة داكنة", "قرفة"],
    allergens: ["soy"],
    image: null,
    nutrition: null,
  },
  {
    slug: "mix",
    nameEn: "Mix",
    nameAr: "ميكس",
    kcalPerPiece: null,
    price: PRICE,
    // CONFIRM: no printed label yet; a sage from the brand palette.
    band: "#5F6A55",
    // CONFIRM: assumes one jar holds pieces of all four flavors.
    taste: "تشكيلة من أربع نكهات في علبة واحدة",
    points: [],
    ingredients: ["شوكولاتة داكنة", "جزر", "شوكولاتة داكنة بالبندق", "شوكولاتة داكنة بالفول السوداني"],
    allergens: [],
    image: null,
    nutrition: null,
    mixOf: ["dark-chocolate", "carrot", "hazelnut", "peanut-butter"],
  },
  // ---- The chocolate line --------------------------------------------------------------
  // Calories from the recipes (Sadeq, 5 Dec 2026): chocolate per the calorie table (dark 560,
  // milk 570 kcal per 100 g), milk recipes with the same 200 g of chocolate, mango dried, sour
  // dried grapes counted like raisins (~300 per 100 g); salt and vanilla ~0. Ordinary chocolate
  // calories: NOT the truffles' lower-calorie promise. The figures change with the chocolate's
  // brand and cocoa %: recalculate from its label when we have it.
  // Allergens: soy from the chocolate (the dark chocolate truffle's label shows it comes with
  // the chocolate), milk in the milk chocolate, tree nuts where the recipe has hazelnut/almond.
  // On sale (Sadeq, 5 Dec 2026): 6,000 IQD a pack of ~92 g; stock is set on /admin «المنتجات».
  // A pack counts like a jar (free delivery from 3, coupons, the order limit).
  // CONFIRM: photos, salt/vanilla in every recipe, the milk chocolate's label (soy?).
  {
    slug: "choc-dark",
    line: "chocolate",
    packG: CHOC_PACK_G,
    nameEn: "Chocolate · Dark",
    nameAr: "دارك شوكولات",
    kcalPerPiece: null,
    kcalPer10g: 56,
    kcalPer100g: 560,
    price: CHOC_PRICE,
    band: "#2E2926",
    taste: "شوكولاتة داكنة سادة",
    points: [],
    ingredients: ["شوكولاتة داكنة"],
    allergens: ["soy"],
    image: null,
    chocLabel: {
      image: "/products/nutrition/choc-dark.png",
      per100: { fatG: 31.3, satFatG: 18.5, sodiumMg: 24, carbG: 61.2, fibreG: 7.0, sugarsG: 47.9, proteinG: 4.9 },
      ingredientsEn: "Dark chocolate, salt, vanilla.",
      ingredientsAr: "شوكولاتة داكنة، ملح، فانيلا.",
      containsEn: "Soy.",
      containsAr: "صويا.",
    },
    nutrition: null,
  },
  {
    slug: "choc-dark-hazelnut",
    line: "chocolate",
    packG: CHOC_PACK_G,
    nameEn: "Chocolate · Dark Hazelnut",
    nameAr: "دارك شوكولات بالبندق",
    kcalPerPiece: null,
    kcalPer10g: 58,
    kcalPer100g: 576,
    price: CHOC_PRICE,
    band: "#5A3E2B",
    taste: "شوكولاتة داكنة مع البندق",
    points: [],
    ingredients: ["شوكولاتة داكنة", "بندق"],
    allergens: ["soy", "treenuts"],
    image: null,
    chocLabel: {
      image: "/products/nutrition/choc-dark-hazelnut.png",
      per100: { fatG: 38.1, satFatG: 15.3, sodiumMg: 18, carbG: 50.9, fibreG: 7.6, sugarsG: 37.9, proteinG: 7.2 },
      ingredientsEn: "Dark chocolate, hazelnuts, salt, vanilla.",
      ingredientsAr: "شوكولاتة داكنة، بندق، ملح، فانيلا.",
      containsEn: "Soy, tree nuts (hazelnut).",
      containsAr: "صويا، مكسرات (بندق).",
    },
    nutrition: null,
  },
  {
    slug: "choc-dark-raisin-cardamom",
    line: "chocolate",
    packG: CHOC_PACK_G,
    nameEn: "Chocolate · Dark Raisin & Cardamom",
    nameAr: "دارك شوكولات بالزبيب والهيل",
    kcalPerPiece: null,
    kcalPer10g: 50,
    kcalPer100g: 500,
    price: CHOC_PRICE,
    band: "#4A2E2A",
    taste: "شوكولاتة داكنة مع الزبيب والهيل",
    points: [],
    ingredients: ["شوكولاتة داكنة", "زبيب", "هيل"],
    allergens: ["soy"],
    image: null,
    chocLabel: {
      image: "/products/nutrition/choc-dark-raisin-cardamom.png",
      per100: { fatG: 24.2, satFatG: 14.3, sodiumMg: 21, carbG: 65.3, fibreG: 6.2, sugarsG: 50.5, proteinG: 4.5 },
      ingredientsEn: "Dark chocolate, raisins, cardamom, salt, vanilla.",
      ingredientsAr: "شوكولاتة داكنة، زبيب، هيل، ملح، فانيلا.",
      containsEn: "Soy.",
      containsAr: "صويا.",
    },
    nutrition: null,
  },
  {
    slug: "choc-milk-mango-almond",
    line: "chocolate",
    packG: CHOC_PACK_G,
    nameEn: "Chocolate · Milk Mango & Almond",
    nameAr: "ملك شوكولات بالمانجا واللوز",
    kcalPerPiece: null,
    kcalPer10g: 54,
    kcalPer100g: 537,
    price: CHOC_PRICE,
    band: "#8A5A2B",
    taste: "شوكولاتة بالحليب مع المانجا المجففة واللوز",
    points: [],
    ingredients: ["شوكولاتة بالحليب", "مانجا مجففة", "لوز"],
    allergens: ["milk", "soy", "treenuts"],
    image: null,
    chocLabel: {
      image: "/products/nutrition/choc-milk-mango-almond.png",
      per100: { fatG: 28.2, satFatG: 14.4, sodiumMg: 81, carbG: 57.6, fibreG: 4.3, sugarsG: 48.1, proteinG: 8.5 },
      ingredientsEn: "Milk chocolate, dried mango, almonds, salt, vanilla.",
      ingredientsAr: "شوكولاتة بالحليب، مانجا مجففة، لوز، ملح، فانيلا.",
      containsEn: "Milk, soy, tree nuts (almond).",
      containsAr: "حليب، صويا، مكسرات (لوز).",
    },
    nutrition: null,
  },
  {
    slug: "choc-milk-sweet-sour",
    line: "chocolate",
    packG: CHOC_PACK_G,
    nameEn: "Chocolate · Milk Sweet & Sour",
    nameAr: "ملك شوكولات حامض حلو",
    kcalPerPiece: null,
    kcalPer10g: 53,
    kcalPer100g: 535,
    price: CHOC_PRICE,
    band: "#7A4B35",
    taste: "شوكولاتة بالحليب مع الزبيب والعنب المجفف الحامض",
    points: [],
    ingredients: ["شوكولاتة بالحليب", "زبيب", "عنب مجفف حامض"],
    allergens: ["milk", "soy"],
    image: null,
    chocLabel: {
      image: "/products/nutrition/choc-milk-sweet-sour.png",
      per100: { fatG: 25.9, satFatG: 16.1, sodiumMg: 70, carbG: 62.0, fibreG: 3.4, sugarsG: 52.5, proteinG: 7.0 },
      ingredientsEn: "Milk chocolate, raisins, sour dried grapes, salt, vanilla.",
      ingredientsAr: "شوكولاتة بالحليب، زبيب، عنب مجفف حامض، ملح، فانيلا.",
      containsEn: "Milk, soy.",
      containsAr: "حليب، صويا.",
    },
    nutrition: null,
  },
  // A mixed chocolate pack (Sadeq, 11 Dec 2026): pieces of the chocolate flavors, 6,000 IQD like
  // the others. Calories and allergens come from the flavors inside (kcalText, mixParts).
  // CONFIRM: which flavors go in it (assumed all five) and its pack weight.
  {
    slug: "choc-mix",
    line: "chocolate",
    packG: CHOC_PACK_G,
    nameEn: "Chocolate · Mix",
    nameAr: "ميكس شوكولات",
    kcalPerPiece: null,
    price: CHOC_PRICE,
    band: "#5F6A55",
    taste: "تشكيلة من نكهات الشوكولاتة في علبة واحدة",
    points: [],
    ingredients: ["دارك شوكولات", "دارك شوكولات بالبندق", "دارك شوكولات بالزبيب والهيل", "ملك شوكولات بالمانجا واللوز", "ملك شوكولات حامض حلو"],
    allergens: [],
    image: null,
    nutrition: null,
    mixOf: ["choc-dark", "choc-dark-hazelnut", "choc-dark-raisin-cardamom", "choc-milk-mango-almond", "choc-milk-sweet-sour"],
  },
];

// Points that are true for every flavor.
export const sharedPoints = [
  "بلا سكر مضاف، وبلا دهون أو زبدة مضافة",
  "خضار بنسبة لا تقل عن 60%، وغنية بالألياف",
  "بلا مواد حافظة",
  "قليلة ومحسوبة السعرات",
];

// Flavors that contain nuts, for the allergy note.
export const nutNote = "تحتوي جميع النكهات على الصويا. الجزر: حليب، جوز، جوز الهند. البندق: مكسرات (بندق). الفول السوداني: فول سوداني. بالحليب بالمانجو: حليب.";

// ---- The live list: this file's products plus what the team set on /admin ----------------------
// /admin «المنتجات» (ProductSetting, keyed by the product's slug) can rename a product, change its
// price, photos, description and nutrition photo, and add new products. The slug is the product's
// id (orders, coupons, gifts, reports and the delivery companies all use it): it never changes, and
// nothing here ever removes a product (hidden ones stay in the list for old orders and the team).
// applyCatalog() is called with the rows wherever they are read (website, app, server), so
// `products`, `truffles`, `chocolates` and getProduct() always give the merged list.

export type CatalogRow = {
  slug: string;
  nameAr?: string | null;
  nameEn?: string | null;
  price?: number | null;
  line?: string | null;
  images?: (string | null)[] | null;
  description?: string | null;
  nutritionImage?: string | null;
  ingredients?: string | null;
  allergens?: (string | null)[] | null;
  comingSoon?: boolean | null;
  custom?: boolean | null;
  sort?: number | null;
  createdAt?: string | null;
};

export const products: Product[] = [...baseProducts];
export const truffles: Product[] = [];
export const chocolates: Product[] = [];

const ALLERGENS = new Set(["treenuts", "peanuts", "milk", "soy", "coconut", "gluten"]);
const text = (v: string | null | undefined) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const firstLine = (v: string | undefined) => v?.split("\n").map((x) => x.trim()).find(Boolean);

function merged(base: Product | undefined, r: CatalogRow): Product | null {
  const images = (r.images ?? []).filter((x): x is string => typeof x === "string" && x.length > 0);
  const description = text(r.description);
  const price = Number.isInteger(r.price) && (r.price as number) > 0 ? (r.price as number) : undefined;
  const allergens = (r.allergens ?? []).filter((a): a is Allergen => typeof a === "string" && ALLERGENS.has(a));
  if (base) {
    return {
      ...base,
      nameAr: text(r.nameAr) ?? base.nameAr,
      nameEn: text(r.nameEn) ?? base.nameEn,
      price: price ?? base.price,
      image: images[0] ?? base.image,
      images: images.length ? images : base.image ? [base.image] : [],
      taste: firstLine(description) ?? base.taste,
      description,
      nutritionPhoto: text(r.nutritionImage),
      ingredientsText: text(r.ingredients),
      // Allergens of a product from this file come from its approved label: kept as they are.
      comingSoon: r.comingSoon ?? base.comingSoon,
    };
  }
  if (!r.custom || !text(r.nameAr) || !price) return null;
  const line: ProductLine = r.line === "chocolate" ? "chocolate" : "truffle";
  return {
    slug: r.slug,
    line,
    custom: true,
    nameAr: text(r.nameAr)!,
    nameEn: text(r.nameEn) ?? text(r.nameAr)!,
    kcalPerPiece: null,
    price,
    band: line === "chocolate" ? "#5F4A3A" : "#8A5A4A",
    taste: firstLine(description) ?? "",
    description,
    points: [],
    ingredients: [],
    ingredientsText: text(r.ingredients),
    allergens,
    image: images[0] ?? null,
    images,
    nutritionPhoto: text(r.nutritionImage),
    nutrition: null,
    comingSoon: r.comingSoon ?? false,
  };
}

// Rebuilds the live list in place (the arrays keep their identity, so every import sees it).
export function applyCatalog(rows: CatalogRow[] | null | undefined): void {
  const by = new Map((rows ?? []).filter((r) => r && r.slug).map((r) => [r.slug, r]));
  const rank = new Map<string, number>();
  const list: Product[] = [];
  baseProducts.forEach((b, i) => {
    const r = by.get(b.slug);
    list.push(r ? (merged(b, r) ?? b) : b);
    rank.set(b.slug, r?.sort ?? i * 10);
  });
  const added = [...by.values()]
    .filter((r) => !baseProducts.some((b) => b.slug === r.slug))
    .sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")));
  added.forEach((r, i) => {
    const p = merged(undefined, r);
    if (!p) return;
    list.push(p);
    rank.set(p.slug, r.sort ?? 10_000 + i);
  });
  list.sort((a, b) => (rank.get(a.slug) ?? 0) - (rank.get(b.slug) ?? 0));
  products.splice(0, products.length, ...list);
  truffles.splice(0, truffles.length, ...list.filter((p) => lineOf(p) === "truffle"));
  chocolates.splice(0, chocolates.length, ...list.filter((p) => lineOf(p) === "chocolate"));
}

// A new product's slug (its permanent id), from its English (or Arabic) name: unique, never reused.
export function newSlug(name: string, taken: Iterable<string>): string {
  const used = new Set([...baseProducts.map((p) => p.slug), ...taken]);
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

export const isBaseProduct = (slug: string) => baseProducts.some((p) => p.slug === slug);
// A product exactly as in this file (before /admin changes).
export const baseProduct = (slug: string) => baseProducts.find((p) => p.slug === slug) ?? null;

export function getProduct(slug: string): Product | undefined {
  return products.find((p) => p.slug === slug);
}

// The flavors inside a mixed jar ([] for a single flavor).
export function mixParts(p: Product): Product[] {
  return (p.mixOf ?? []).map((s) => getProduct(s)).filter((x): x is Product => Boolean(x && x.slug !== p.slug));
}

export const isMix = (p: Product) => mixParts(p).length > 0;

// Calories per piece as shown: «38» for a flavor, «28–45» for a mixed jar (lowest to highest
// of the flavors inside, from their labels). Never a made-up average.
export const lineOf = (p: Product): ProductLine => p.line ?? "truffle";
// Products the same line as this one (the «others» on a product page).
export const sameLine = (p: Product) => products.filter((x) => x.slug !== p.slug && lineOf(x) === lineOf(p));

export function kcalText(p: Product): string {
  if (p.kcalPerPiece != null) return String(p.kcalPerPiece);
  if (p.kcalPer10g != null) return String(p.kcalPer10g);
  // A mixed pack of the chocolate line: the range per 10 g of the flavors inside.
  const choc = lineOf(p) === "chocolate";
  const ks = mixParts(p)
    .map((x) => (choc ? x.kcalPer10g : x.kcalPerPiece))
    .filter((k): k is number => k != null);
  if (!ks.length) return "";
  const lo = Math.min(...ks);
  const hi = Math.max(...ks);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

// False while a flavor's calories aren't calculated yet: show no number and no calorie claim.
export const hasKcal = (p: Product) => kcalText(p) !== "";

// The shared points for this product: without calculated calories, no calorie claim.
export const sharedPointsFor = (p: Product) => (hasKcal(p) ? sharedPoints : sharedPoints.filter((x) => !x.includes("السعرات")));

// The words after the number: a flavor's is an average; a mixed jar's depends on the piece.
export const kcalUnitEn = (p: Product) =>
  p.kcalPer10g != null ? "per 10 g" : isMix(p) ? (lineOf(p) === "chocolate" ? "per 10 g, by flavor" : "per piece, by flavor") : "average piece";
export const kcalUnitAr = (p: Product) =>
  p.kcalPer10g != null ? "سعرة لكل 10 غ" : isMix(p) ? (lineOf(p) === "chocolate" ? "سعرة لكل 10 غ حسب النكهة" : "سعرات القطعة حسب النكهة") : "متوسط سعرات القطعة";

applyCatalog([]);
