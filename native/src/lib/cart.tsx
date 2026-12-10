// The cart on this phone: which products and how many. Kept on the phone (AsyncStorage), so it
// is still there when the app is opened again. Prices come from the shared product data.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getProduct } from "@shared/products";

export type CartLine = { slug: string; qty: number };

type Cart = {
  ready: boolean;
  lines: CartLine[];
  count: number; // items (jars and packs)
  jars: number; // truffle jars only: the free delivery rule counts these
  total: number; // IQD, before delivery
  add: (slug: string, qty?: number) => void;
  setQty: (slug: string, qty: number) => void;
  clear: () => void;
};

const KEY = "elue.cart.v1";
const CartContext = createContext<Cart | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as CartLine[]) : [];
        // Only products that still exist and can be ordered.
        setLines(saved.filter((l) => getProduct(l.slug) && !getProduct(l.slug)?.comingSoon && l.qty > 0));
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (ready) AsyncStorage.setItem(KEY, JSON.stringify(lines)).catch(() => {});
  }, [lines, ready]);

  const value = useMemo<Cart>(() => {
    let count = 0;
    let jars = 0;
    let total = 0;
    for (const l of lines) {
      const p = getProduct(l.slug);
      if (!p) continue;
      count += l.qty;
      if ((p.line ?? "truffle") === "truffle") jars += l.qty;
      total += p.price * l.qty;
    }
    return {
      ready,
      lines,
      count,
      jars,
      total,
      add: (slug, qty = 1) =>
        setLines((prev) => {
          const found = prev.find((l) => l.slug === slug);
          if (found) return prev.map((l) => (l.slug === slug ? { ...l, qty: Math.min(20, l.qty + qty) } : l));
          return [...prev, { slug, qty }];
        }),
      setQty: (slug, qty) =>
        setLines((prev) => (qty <= 0 ? prev.filter((l) => l.slug !== slug) : prev.map((l) => (l.slug === slug ? { ...l, qty: Math.min(20, qty) } : l)))),
      clear: () => setLines([]),
    };
  }, [lines, ready]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): Cart {
  const c = useContext(CartContext);
  if (!c) throw new Error("useCart outside CartProvider");
  return c;
}
