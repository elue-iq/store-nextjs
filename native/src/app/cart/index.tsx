// «السلة»: what's in the cart, the total, and the free delivery hint.
// «إتمام الطلب» opens the checkout (sign-in, delivery details, the order).

import { GiftBanner } from "@/components/GiftBanner";
import { NotifyStrip } from "@/components/NotifyStrip";
import { useEffect, useState } from "react";
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { getProduct } from "@shared/products";
import { deliveryNote, formatIQD, freeDeliveryFor, freeDeliveryHint } from "@shared/site";
import { ProductVisual, QtyStepper } from "@/components/product";
import { Button, Card, Divider, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { getQuote, onAppGift } from "@/lib/orders";
import { colors, space } from "@/theme";

export default function CartScreen() {
  const cart = useCart();
  const auth = useAuth();
  const signedIn = auth.status === "signedIn";
  const [serverFree, setServerFree] = useState<boolean | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => onAppGift(() => setTick((n) => n + 1)), []);
  // The server's answer (the app gift, the 45,000 rule), the same one checkout uses.
  const key = JSON.stringify([cart.lines.map((l) => [l.slug, l.qty]), signedIn, tick]);
  useEffect(() => {
    if (!cart.lines.length || auth.status === "loading") return;
    let live = true;
    getQuote(cart.lines.map((l) => ({ slug: l.slug, qty: l.qty })), signedIn)
      .then((q) => live && setServerFree(q ? q.freeDelivery : null))
      .catch(() => live && setServerFree(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, auth.status]);

  if (cart.ready && !cart.lines.length) {
    return (
      <View style={styles.empty}>
        <T v="title">السلة فارغة</T>
        <T v="small" style={{ marginTop: space.xs }}>
          اختاروا نكهاتكم وتنضاف هنا.
        </T>
        <Button title="تسوّقوا" onPress={() => router.navigate("/")} style={{ marginTop: space.xl, alignSelf: "stretch" }} />
      </View>
    );
  }

  const free = serverFree ?? freeDeliveryFor(cart.total);
  const hint = free ? "" : freeDeliveryHint(cart.total);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      {cart.lines.map((l) => {
        const p = getProduct(l.slug);
        if (!p) return null;
        return (
          <View key={l.slug} style={styles.line}>
            <View style={{ width: 76 }}>
              <ProductVisual product={p} height={76} />
            </View>
            <View style={{ flex: 1, gap: space.xs }}>
              <T v="label" lines={2}>
                {p.nameAr}
              </T>
              <T v="small">{formatIQD(p.price * l.qty)}</T>
            </View>
            <QtyStepper value={l.qty} min={0} onChange={(n) => cart.setQty(l.slug, n)} />
          </View>
        );
      })}

      <GiftBanner style={{ marginTop: space.lg }} />
      <NotifyStrip style={{ marginTop: space.lg }} />
      <Card style={{ marginTop: space.lg }}>
        <View style={styles.total}>
          <T v="title">المجموع</T>
          <T v="title">{formatIQD(cart.total)}</T>
        </View>
        <Divider />
        <T v="small">{free ? "التوصيل مجاني لطلبكم" : deliveryNote()}</T>
        {hint ? (
          <T v="label" style={{ marginTop: space.sm, color: colors.terracotta }}>
            {hint}
          </T>
        ) : null}
      </Card>

      <Button
        title={`إتمام الطلب · ${formatIQD(cart.total)}`}
        onPress={() => router.push("/cart/checkout")}
        style={{ marginTop: space.xl }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl, backgroundColor: colors.cream },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.paper,
    borderRadius: 14,
    padding: space.md,
    marginBottom: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
