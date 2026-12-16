// The products (/admin «المنتجات», the same as the website): everything shown about a product,
// plus sold out, hidden and discounts. Nothing about a product is in the app's code, so a change on
// /admin shows here without a new release. Read with the public API key on open and when the app
// comes back; the shared list (@shared/products) is updated in place and screens re-render through
// useCatalog(). The last list read is kept on the phone, so the shop opens straight away (and
// offline); if a read fails the list stays as it was (the server still checks and prices every order).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { catalogFrom, type Catalog, type ProductSettingRow } from "@shared/product-settings";
import { CATALOG_FIELDS } from "@shared/products";
import { gql } from "./api";
import { backend } from "./config";

const KEY = `elue.catalog.v2.${backend.stage}`;

let catalog: Catalog = catalogFrom(null);
let version = 0;
let fresh = false; // read from the server in this session
// What happened on the last read, shown on the test backend's home screen.
export let catalogStatus = "…";
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((f) => f());
};

export async function loadCatalog(): Promise<void> {
  try {
    const d = await gql<{ listProductSettings: { items: ProductSettingRow[] } }>(
      `query { listProductSettings(limit: 500) { items { ${CATALOG_FIELDS} } } }`,
      {},
      "key",
    );
    const rows = d.listProductSettings?.items;
    if (!Array.isArray(rows)) {
      catalogStatus = "no rows";
      changed();
      return console.warn("catalog: no rows", backend.stage);
    }
    catalog = catalogFrom(rows);
    fresh = true;
    catalogStatus = `${rows.length} products ✓`;
    changed();
    AsyncStorage.setItem(KEY, JSON.stringify(rows)).catch(() => {});
  } catch (err) {
    catalogStatus = `error: ${err instanceof Error ? err.message : String(err)}`.slice(0, 120);
    changed();
    console.warn("catalog read failed", backend.stage, err instanceof Error ? err.message : err);
  }
}

// The list kept from the last time, used until the server answers.
async function loadSaved(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const rows = raw ? (JSON.parse(raw) as ProductSettingRow[]) : null;
    if (fresh || !Array.isArray(rows)) return;
    catalog = catalogFrom(rows);
    changed();
  } catch {}
}

let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  void loadSaved();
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
