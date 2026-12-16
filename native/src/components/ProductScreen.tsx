// A product, exactly as set on /admin «المنتجات» (the same as the website): photos, name,
// calories, price, quantity and «add to cart», the description and points, the ingredients, what
// it contains, and the nutrition-facts photo.

import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { descriptionLines, getProduct, sameLine, type Product } from "@shared/products";
import { containsText } from "@shared/care";
import { colors, fonts, radius, siteImage, space } from "@/theme";
import { AddToCart, Kcal, Price, ProductCard, ProductVisual, QtyStepper } from "./product";
import { Divider, T } from "./ui";
import { useCatalog } from "@/lib/catalog";

export function ProductScreen({ base }: { base: string }) {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  useCatalog(); // re-render when /admin changes the product
  const p = getProduct(String(slug));
  const [qty, setQty] = useState(1);
  const { width } = useWindowDimensions();

  if (!p) {
    return (
      <View style={styles.missing}>
        <T v="title">ما لكينا هذا المنتج.</T>
      </View>
    );
  }

  const more = p.images.slice(1);
  const lines = descriptionLines(p.description);
  const contains = containsText(p);
  const slideW = width - space.lg * 2;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: p.nameAr }} />

      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: slideW }}>
        <View style={{ width: slideW }}>
          <ProductVisual product={p} height={slideW} />
        </View>
        {more.map((src) => (
          <View key={src} style={{ width: slideW }}>
            <Image source={{ uri: siteImage(src) }} style={{ width: slideW, height: slideW, borderRadius: radius.label }} contentFit="cover" accessibilityLabel={p.nameEn} />
          </View>
        ))}
      </ScrollView>

      <View style={{ marginTop: space.xl, gap: space.xs }}>
        <T v="h1">{p.nameAr}</T>
        <T en style={styles.nameEn}>
          {p.nameEn}
        </T>
      </View>

      <View style={styles.row}>
        <Kcal product={p} big />
        <Price product={p} big />
      </View>
      {p.size ? <T v="small">{p.size}</T> : null}

      {!p.comingSoon ? (
        <View style={[styles.row, { marginTop: space.lg }]}>
          <QtyStepper value={qty} onChange={setQty} />
          <View style={{ flex: 1 }}>
            <AddToCart product={p} qty={qty} onAdded={() => setQty(1)} />
          </View>
        </View>
      ) : null}

      {lines.length || p.points.length ? <Divider /> : null}
      {lines.map((line) => (
        <T key={line} v="body">
          {line}
        </T>
      ))}
      {p.points.length ? (
        <View style={{ marginTop: space.md, gap: space.xs }}>
          {p.points.map((pt) => (
            <T key={pt} v="small">
              • {pt}
            </T>
          ))}
        </View>
      ) : null}

      {p.ingredients ? (
        <>
          <Divider />
          <T v="title">المكونات</T>
          <T v="body" style={{ marginTop: space.xs }}>
            {p.ingredients}
          </T>
        </>
      ) : null}
      {contains ? (
        <T v="label" style={{ marginTop: space.md }}>
          يحتوي على: {contains}.
        </T>
      ) : null}

      {p.nutritionPhoto ? <NutritionPhoto p={p} width={slideW} /> : null}

      <Others p={p} base={base} />
    </ScrollView>
  );
}

// The nutrition-facts photo at full width, at its own proportions.
function NutritionPhoto({ p, width }: { p: Product; width: number }) {
  const [ratio, setRatio] = useState(0.7);
  return (
    <View style={{ marginTop: space.xl }}>
      <T v="title">القيم الغذائية</T>
      <Image
        source={{ uri: siteImage(p.nutritionPhoto!) }}
        style={{ width, height: width / ratio, marginTop: space.sm, borderRadius: radius.label, backgroundColor: colors.white }}
        contentFit="contain"
        onLoad={(e) => e.source.width && e.source.height && setRatio(e.source.width / e.source.height)}
        accessibilityLabel={`القيم الغذائية: ${p.nameAr}`}
      />
    </View>
  );
}

function Others({ p, base }: { p: Product; base: string }) {
  const catalog = useCatalog();
  const others = sameLine(p).filter((x) => !x.comingSoon && catalog.listed(x.slug)).slice(0, 4);
  if (!others.length) return null;
  return (
    <View style={{ marginTop: space.xxl }}>
      <T v="h2">{p.line === "chocolate" ? "شوكولاتة ثانية" : "نكهات ثانية"}</T>
      <View style={styles.grid}>
        {others.map((x) => (
          <View key={x.slug} style={styles.cell}>
            <ProductCard product={x} href={`${base}/product/${x.slug}`} />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.cream },
  nameEn: { fontFamily: fonts.displayItalic, fontSize: 18, color: colors.muted },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, marginTop: space.lg },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.lg, marginTop: space.md },
  cell: { width: "47%" },
});
