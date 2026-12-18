// The pages a notification or the app's offer pop-up can open (/admin picks one). Website paths:
// the website opens them as they are, the app maps them to its own screens (native/src/lib/links.ts).
import { products } from "./products";

export type ShopLink = { url: string; label: string };

// Built when asked (the product list comes from /admin, so it isn't there when this file loads).
export function shopLinks(): ShopLink[] {
  return [
    { url: "/", label: "الصفحة الرئيسية" },
    { url: "/#flavors", label: "الترافل" },
    { url: "/#chocolate", label: "الشوكولاتة" },
    ...products.map((p) => ({ url: `/products/${p.slug}`, label: p.nameAr })),
    { url: "/order", label: "السلة" },
    { url: "/account", label: "حسابي" },
  ];
}
