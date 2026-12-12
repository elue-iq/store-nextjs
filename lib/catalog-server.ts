// The website's server side: reads the team's product settings (/admin «المنتجات») with the public
// API key and brings the product list up to date (lib/products.ts applyCatalog). Cached for 30 s,
// so a change on /admin shows on the site within about half a minute. If it can't be read, the
// list stays as it was (never empty): the server still checks and prices every order.

import outputs from "@/amplify_outputs.json";
import { applyCatalog } from "./products";
import type { ProductSettingRow } from "./product-settings";

const FIELDS =
  "slug available hidden discount nameAr nameEn price line images description nutritionImage ingredients allergens comingSoon custom sort createdAt";

export async function loadCatalog(): Promise<ProductSettingRow[] | null> {
  const api = (outputs as { data?: { url?: string; api_key?: string } }).data;
  if (!api?.url || !api.api_key) return null;
  try {
    const res = await fetch(api.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": api.api_key },
      body: JSON.stringify({ query: `query { listProductSettings(limit: 200) { items { ${FIELDS} } } }` }),
      next: { revalidate: 30, tags: ["catalog"] },
    });
    const json = (await res.json()) as { data?: { listProductSettings?: { items?: ProductSettingRow[] } }; errors?: unknown[] };
    const rows = json.data?.listProductSettings?.items;
    if (json.errors?.length || !Array.isArray(rows)) {
      console.warn("catalog read failed", JSON.stringify(json.errors ?? "").slice(0, 300));
      return null;
    }
    applyCatalog(rows);
    return rows;
  } catch (err) {
    console.warn("catalog read failed", err);
    return null;
  }
}
