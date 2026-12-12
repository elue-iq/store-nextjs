// «النكهات»: every product with its calories and price, then the allergy note.

import { Link } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { chocolates, hasKcal, kcalText, kcalUnitAr, nutNote, truffles, type Product } from "@shared/products";
import { AddToCart, Price, ProductVisual } from "@/components/product";
import { Card, T, tap } from "@/components/ui";
import { useCatalog } from "@/lib/catalog";
import { colors, fonts, space } from "@/theme";

export default function Flavors() {
  const catalog = useCatalog();
  const onSale = (list: Product[]) => list.filter((p) => !p.comingSoon && catalog.listed(p.slug));
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <T v="h2">ترافل</T>
      <T v="small" style={{ marginBottom: space.md }}>
        كل نكهة وسعرات حبتها، محسوبة من الوصفة.
      </T>
      {onSale(truffles).map((p) => (
        <Row key={p.slug} p={p} />
      ))}

      {onSale(chocolates).length ? (
        <>
          <T v="h2" style={{ marginTop: space.xxl }}>
            شوكولاتة
          </T>
          <T v="small" style={{ marginBottom: space.md }}>
            السعرات لكل 10 غ.
          </T>
          {onSale(chocolates).map((p) => (
            <Row key={p.slug} p={p} />
          ))}
        </>
      ) : null}

      <Card style={{ marginTop: space.xl }}>
        <T v="label">تنبيه للحساسية</T>
        <T v="small" style={{ marginTop: space.xs }}>
          {nutNote}
        </T>
      </Card>
    </ScrollView>
  );
}

function Row({ p }: { p: Product }) {
  return (
    <View style={styles.row}>
      <Link href={`/flavors/product/${p.slug}`} asChild>
        <Pressable style={styles.rowMain} onPress={tap} accessibilityRole="link" accessibilityLabel={`${p.nameAr}: التفاصيل`}>
          <View style={styles.thumb}>
            <ProductVisual product={p} height={112} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="title" lines={2}>
              {p.nameAr}
            </T>
            <Text style={styles.en}>{p.nameEn}</Text>
            {hasKcal(p) && (
              <Text style={styles.kcal}>
                {kcalText(p)} kcal <Text style={styles.kcalUnit}>{kcalUnitAr(p)}</Text>
              </Text>
            )}
            <Price product={p} />
          </View>
        </Pressable>
      </Link>
      <AddToCart product={p} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl },
  row: {
    backgroundColor: colors.paper,
    borderRadius: 14,
    padding: space.md,
    marginBottom: space.md,
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  rowMain: { flexDirection: "row", gap: space.md, alignItems: "center" },
  thumb: { width: 112 },
  en: { fontFamily: fonts.displayItalic, fontSize: 14, color: colors.muted },
  kcal: { fontFamily: fonts.displayMedium, fontSize: 17, color: colors.ink },
  kcalUnit: { fontFamily: fonts.ar, fontSize: 12, color: colors.muted },
});
