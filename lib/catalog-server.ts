// The website's server side: reads the products (/admin «المنتجات») with the public API key and
// brings the product list up to date (lib/products.ts applyCatalog). Cached for 30 s, so a change on
// /admin shows on the site within about half a minute.
// If it can't be read, the list stays as it was. With no list at all (a fresh server), the page
// fails instead of showing an empty shop: Next.js then keeps serving the last good page.

import outputs from "@/amplify_outputs.json";
import { applyCatalog, CATALOG_FIELDS, products } from "./products";
import type { ProductSettingRow } from "./product-settings";

async function read(): Promise<ProductSettingRow[] | null> {
  const api = (outputs as { data?: { url?: string; api_key?: string } }).data;
  if (!api?.url || !api.api_key) return null;
  try {
    const res = await fetch(api.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": api.api_key },
      body: JSON.stringify({ query: `query { listProductSettings(limit: 500) { items { ${CATALOG_FIELDS} } } }` }),
      next: { revalidate: 30, tags: ["catalog"] },
    });
    const json = (await res.json()) as { data?: { listProductSettings?: { items?: ProductSettingRow[] } }; errors?: unknown[] };
    const rows = json.data?.listProductSettings?.items;
    if (json.errors?.length || !Array.isArray(rows)) {
      console.warn("catalog read failed", JSON.stringify(json.errors ?? "").slice(0, 300));
      return null;
    }
    return rows;
  } catch (err) {
    console.warn("catalog read failed", err);
    return null;
  }
}

export async function loadCatalog(): Promise<ProductSettingRow[] | null> {
  const rows = await read();
  if (rows) {
    applyCatalog(rows);
    return rows;
  }
  if (!products.length) throw new Error("catalog unavailable");
  return null;
}

// For generateStaticParams: at build time a failed read means «build the pages on first visit».
export const tryLoadCatalog = () => loadCatalog().catch(() => null);
