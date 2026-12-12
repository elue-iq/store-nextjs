// The team's product settings (/admin «المنتجات», the same as the website): names, prices,
// photos, descriptions, new products, sold out, hidden and discounts. Read with the public API
// key on open and when the app comes back; the shared list (@shared/products) is updated in
// place and screens re-render through useCatalog(). If it can't be read, the list stays as it
// was (the server still checks and prices every order).

import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { catalogFrom, type Catalog, type ProductSettingRow } from "@shared/product-settings";
import { gql } from "./api";
import { backend } from "./config";

const FIELDS =
  "slug available hidden discount nameAr nameEn price line images description nutritionImage ingredients allergens comingSoon custom sort createdAt";
// A backend from before the products manager (e.g. live before a deploy) knows only these.
const BASIC = "slug available hidden discount";

let catalog: Catalog = catalogFrom(null);
let version = 0;
// What happened on the last read, shown on the test backend's home screen.
export let catalogStatus = "…";
const listeners = new Set<() => void>();

export async function loadCatalog(): Promise<void> {
  try {
    const ask = (fields: string) =>
      gql<{ listProductSettings: { items: ProductSettingRow[] } }>(`query { listProductSettings(limit: 200) { items { ${fields} } } }`, {}, "key");
    const d = await ask(FIELDS).catch((err) => {
      // Older backend: still read sold out, hidden and discounts.
      if (err instanceof Error && /FieldUndefined/.test(err.message)) return ask(BASIC);
      throw err;
    });
    const rows = d.listProductSettings?.items;
    if (!Array.isArray(rows)) {
      catalogStatus = "no rows";
      listeners.forEach((f) => f());
      return console.warn("catalog: no rows", backend.stage);
    }
    catalog = catalogFrom(rows);
    catalogStatus = `${rows.length} settings ✓`;
    version++;
    listeners.forEach((f) => f());
  } catch (err) {
    // Shown in Xcode / Metro logs: e.g. the live backend before the products manager is deployed.
    catalogStatus = `error: ${err instanceof Error ? err.message : String(err)}`.slice(0, 120);
    version++;
    listeners.forEach((f) => f());
    console.warn("catalog read failed", backend.stage, err instanceof Error ? err.message : err);
  }
}

let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  void loadCatalog();
  AppState.addEventListener("change", (s) => s === "active" && void loadCatalog());
}

// The catalog; the calling screen re-renders when it changes.
export function useCatalog(): Catalog {
  const [, setV] = useState(version);
  useEffect(() => {
    watch();
    const f = () => setV(version);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return catalog;
}
