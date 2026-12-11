// A product: photos (swipe to the printed nutrition label), name, calories, price, quantity and
// «add to cart», what it tastes like, the ingredients, what it contains, and the nutrition facts.

import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { getProduct, isMix, mixParts, sameLine, sharedPointsFor, type Product } from "@shared/products";
import { chocolateFacts, truffleFacts } from "@shared/nutrition-facts";
import { colors, fonts, radius, siteImage, space } from "@/theme";
import { AddToCart, Kcal, Price, ProductCard, ProductVisual, QtyStepper } from "./product";
import { Card, Divider, T } from "./ui";

export function ProductScreen({ base }: { base: string }) {
  const { slug } = useLocalSearchParams<{ slug: string }>();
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

  const label = p.nutrition?.image ?? p.chocLabel?.image;
  const slideW = width - space.lg * 2;
  const choc = p.line === "chocolate";
  const ingredientsAr = p.nutrition?.ingredientsAr ?? p.chocLabel?.ingredientsAr;
  const containsAr = p.nutrition?.containsAr ?? p.chocLabel?.containsAr;
  const facts = choc ? chocolateFacts(p) : truffleFacts(p);
  const points = choc ? p.points : [...p.points, ...sharedPointsFor(p)];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: p.nameAr }} />

      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: slideW }}>
        <View style={{ width: slideW }}>
          <ProductVisual product={p} height={slideW} />
        </View>
        {label ? (
          <View style={{ width: slideW }}>
            <Image
              source={{ uri: siteImage(label) }}
              style={{ width: slideW, height: slideW, borderRadius: radius.label, backgroundColor: colors.white }}
              contentFit="contain"
              accessibilityLabel={`القيم الغذائية: ${p.nameAr}`}
            />
          </View>
        ) : null}
      </ScrollView>
      {label ? <T v="caption" style={{ marginTop: space.sm }}>اسحبوا للقيم الغذائية كما مطبوعة على العلبة</T> : null}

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
      {choc && p.packG ? <T v="small">العبوة ≈ {p.packG} غ</T> : null}

      {!p.comingSoon ? (
        <View style={[styles.row, { marginTop: space.lg }]}>
          <QtyStepper value={qty} onChange={setQty} />
          <View style={{ flex: 1 }}>
            <AddToCart product={p} qty={qty} onAdded={() => setQty(1)} />
          </View>
        </View>
      ) : null}

      <Divider />
      <T v="body">{p.taste}</T>
      {points.length ? (
        <View style={{ marginTop: space.md, gap: space.xs }}>
          {points.map((pt) => (
            <T key={pt} v="small">
              • {pt}
            </T>
          ))}
        </View>
      ) : null}

      {isMix(p) ? <MixParts p={p} /> : null}

      {ingredientsAr ? (
        <>
          <Divider />
          <T v="title">المكونات</T>
          <T v="body" style={{ marginTop: space.xs }}>
            {ingredientsAr}
          </T>
        </>
      ) : null}
      {containsAr ? (
        <T v="label" style={{ marginTop: space.md }}>
          يحتوي على: {containsAr}
        </T>
      ) : null}

      {facts.length ? (
        <Card style={{ marginTop: space.xl }}>
          <T v="title">القيم الغذائية</T>
          <T v="caption">{choc ? "لكل 100 غ" : `للحصة (3 حبات، ${p.nutrition?.servingG} غ): ${p.nutrition?.kcalServing} سعرة`}</T>
          <View style={{ marginTop: space.md }}>
            {facts.map((f) => (
              <View key={f.label} style={[styles.fact, f.sub && { paddingStart: space.lg }]}>
                <T v={f.sub ? "small" : "label"}>{f.label}</T>
                <T v={f.sub ? "small" : "label"}>
                  {f.value} {f.unit}
                </T>
              </View>
            ))}
          </View>
          <T v="caption" style={{ marginTop: space.md }}>
            القيم محسوبة من الوصفة. الحبات مو متطابقة بالوزن، لذلك السعرات معدل الحبة.
          </T>
        </Card>
      ) : null}

      <Others p={p} base={base} />
    </ScrollView>
  );
}

function MixParts({ p }: { p: Product }) {
  return (
    <View style={{ marginTop: space.md, gap: space.xs }}>
      <T v="title">داخل العلبة</T>
      {mixParts(p).map((x) => (
        <T key={x.slug} v="small">
          • {x.nameAr}: {x.kcalPerPiece} kcal · يحتوي على: {x.nutrition?.containsAr}
        </T>
      ))}
    </View>
  );
}

function Others({ p, base }: { p: Product; base: string }) {
  const others = sameLine(p).filter((x) => !x.comingSoon).slice(0, 4);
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
  fact: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.lg, marginTop: space.md },
  cell: { width: "47%" },
});
