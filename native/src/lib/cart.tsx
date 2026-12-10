// The cart on this phone: which products and how many. Kept on the phone (AsyncStorage), so it
// is still there when the app is opened again. Prices come from the shared product data.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getProduct } from "@shared/products";

export type CartLine = { slug: string; qty: number };

type CartActions = {
  add: (slug: string, qty?: number) => void;
  setQty: (slug: string, qty: number) => void;
  clear: () => void;
};

type Cart = CartActions & {
  ready: boolean;
  lines: CartLine[];
  count: number; // items (jars and packs)
  jars: number; // truffle jars only: the free delivery rule counts these
  total: number; // IQD, before delivery
};

const KEY = "elue.cart.v1";
const CartContext = createContext<Cart | null>(null);
// The actions never change, so buttons that only add to the cart do not re-render on every change.
const ActionsContext = createContext<CartActions | null>(null);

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
    if (!ready) return;
    const t = setTimeout(() => AsyncStorage.setItem(KEY, JSON.stringify(lines)).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [lines, ready]);

  const add = useCallback<CartActions["add"]>(
    (slug, qty = 1) =>
      setLines((prev) => {
        const found = prev.find((l) => l.slug === slug);
        if (found) return prev.map((l) => (l.slug === slug ? { ...l, qty: Math.min(20, l.qty + qty) } : l));
        return [...prev, { slug, qty }];
      }),
    [],
  );
  const setQty = useCallback<CartActions["setQty"]>(
    (slug, qty) =>
      setLines((prev) => (qty <= 0 ? prev.filter((l) => l.slug !== slug) : prev.map((l) => (l.slug === slug ? { ...l, qty: Math.min(20, qty) } : l)))),
    [],
  );
  const clear = useCallback(() => setLines([]), []);
  const actions = useMemo<CartActions>(() => ({ add, setQty, clear }), [add, setQty, clear]);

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
    return { ready, lines, count, jars, total, add, setQty, clear };
  }, [lines, ready, add, setQty, clear]);

  return (
    <ActionsContext.Provider value={actions}>
      <CartContext.Provider value={value}>{children}</CartContext.Provider>
    </ActionsContext.Provider>
  );
}

export function useCart(): Cart {
  const c = useContext(CartContext);
  if (!c) throw new Error("useCart outside CartProvider");
  return c;
}

// For buttons that only add or change quantities: never re-renders when the cart changes.
export function useCartActions(): CartActions {
  const c = useContext(ActionsContext);
  if (!c) throw new Error("useCartActions outside CartProvider");
  return c;
}
