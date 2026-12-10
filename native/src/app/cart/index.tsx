// «السلة»: what's in the cart, the total, and the free delivery hint.
// Sign-in and placing the order come in the next step of the app (same backend as the website).

import { router } from "expo-router";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { getProduct } from "@shared/products";
import { deliveryNote, formatIQD, freeDeliveryFor, freeDeliveryHint } from "@shared/site";
import { ProductVisual, QtyStepper } from "@/components/product";
import { Button, Card, Divider, T } from "@/components/ui";
import { useCart } from "@/lib/cart";
import { colors, space } from "@/theme";

export default function CartScreen() {
  const cart = useCart();

  if (cart.ready && !cart.lines.length) {
    return (
      <View style={styles.empty}>
        <T v="title">السلة فارغة</T>
        <T v="small" style={{ marginTop: space.xs }}>
          اختاروا نكهاتكم وتنضاف هنا.
        </T>
        <Button title="شوفوا النكهات" onPress={() => router.navigate("/flavors")} style={{ marginTop: space.xl, alignSelf: "stretch" }} />
      </View>
    );
  }

  const free = freeDeliveryFor(cart.jars);
  const hint = freeDeliveryHint(cart.jars);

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
        onPress={() =>
          Alert.alert("قريباً بالتطبيق", "التسجيل وإتمام الطلب من التطبيق بالخطوة الجاية. هسه تكدرون تطلبون من الموقع.")
        }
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
