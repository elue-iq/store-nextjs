// A page of the shop (a website path from /admin: a notification, the offer pop-up) opened on the
// app's own screen: /products/<slug> → the product, /#chocolate → Home on the chocolate, /order →
// the cart, …?order=EL-0123 → that order. A full https:// address opens in the browser.

import { router } from "expo-router";
import { Linking } from "react-native";
import { gql } from "./api";
import { visitorId } from "./visitor";

// A notification from /admin was opened (its link carries ?n=<campaign>): counted on the campaign,
// like the website does (lib/track.ts push_open).
export async function reportOpen(url: string): Promise<void> {
  const n = url.match(/[?&]n=([0-9a-f-]{36})/)?.[1];
  if (!n) return;
  try {
    await gql(`mutation($visitor:String!,$events:AWSJSON!){track(visitor:$visitor,events:$events)}`, {
      visitor: await visitorId(),
      events: JSON.stringify([{ type: "push_open", data: n, path: url.split("?")[0], at: Date.now() }]),
    }, "key");
  } catch {}
}

export function openLink(url: string | null | undefined): void {
  const u = String(url ?? "").trim();
  if (!u) return;
  if (/^https?:\/\//i.test(u)) {
    void Linking.openURL(u).catch(() => {});
    return;
  }
  const order = u.match(/[?&]order=([^&#]+)/)?.[1];
  if (order) return router.navigate({ pathname: "/orders", params: { order: decodeURIComponent(order) } });
  const path = u.split(/[?#]/)[0];
  const hash = u.includes("#") ? u.slice(u.indexOf("#") + 1) : "";
  const product = path.match(/^\/products\/([^/]+)/)?.[1];
  if (product) return router.navigate(`/product/${decodeURIComponent(product)}`);
  if (path === "/order" || path === "/cart") return router.navigate("/cart");
  if (path.startsWith("/account")) return router.navigate("/account");
  if (path.startsWith("/orders")) return router.navigate("/orders");
  if (hash === "chocolate") return router.navigate({ pathname: "/", params: { line: "chocolate" } });
  if (hash === "flavors") return router.navigate({ pathname: "/", params: { line: "truffle" } });
  router.navigate("/");
}
