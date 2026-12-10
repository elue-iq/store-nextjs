"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "./CartProvider";
import { isNativeApp, isNativeUa } from "@/lib/native-push";

// The App Store app has a native tab bar (mobile/ios/App/App/CapacitorView.swift): الرئيسية،
// النكهات، السلة، حسابي. This connects the site to it:
// - <html class="native-app"> hides the site's own header links (the tab bar has them);
// - a tab opens its page without a reload (the app sends an «elue:navigate» event);
// - the tab bar shows how many items are in the cart.
type Webkit = { messageHandlers?: { eluetab?: { postMessage: (m: unknown) => void } } };

export function NativeAppBridge() {
  const router = useRouter();
  const { count, ready } = useCart();

  useEffect(() => {
    if (!(isNativeApp() || isNativeUa())) return;
    document.documentElement.classList.add("native-app");
    const w = window as unknown as { __elueNav?: boolean };
    w.__elueNav = true;
    const open = (e: Event) => {
      const path = String((e as CustomEvent<string>).detail ?? "");
      if (path.startsWith("/")) router.push(path);
    };
    window.addEventListener("elue:navigate", open);
    return () => {
      window.removeEventListener("elue:navigate", open);
      w.__elueNav = false;
    };
  }, [router]);

  useEffect(() => {
    if (!ready) return;
    try {
      (window as unknown as { webkit?: Webkit }).webkit?.messageHandlers?.eluetab?.postMessage({ cart: count });
    } catch {}
  }, [count, ready]);

  return null;
}
