// Product pieces: the photo (or a drawn tile for products without one), the price, the
// «add to cart» button with its quantity, and the product card used in lists.

import { Image } from "expo-image";
import { Link } from "expo-router";
import { memo, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { hasKcal, kcalText, kcalUnitAr, lineOf, type Product } from "@shared/products";
import { formatIQD } from "@shared/site";
import { useCartActions } from "@/lib/cart";
import { colors, fonts, radius, siteImage, space } from "@/theme";
import { Button, Logo, T, tap } from "./ui";
import { useCatalog } from "@/lib/catalog";

export const ProductVisual = memo(function ProductVisual({ product, height = 180 }: { product: Product; height?: number }) {
  if (product.image) {
    return (
      <Image
        source={{ uri: siteImage(product.image) }}
        style={{ width: "100%", height, borderRadius: radius.label, backgroundColor: colors.sand }}
        contentFit="cover"
        transition={150}
        cachePolicy="memory-disk"
        recyclingKey={product.slug}
        accessibilityLabel={`ÉLUE ${product.nameEn}`}
      />
    );
  }
  // No photo yet (the chocolate line): a tile in the product's own colour, like the website.
  if (height <= 96) {
    // Small thumbnail (cart): just the mark in the product's colour.
    return (
      <View style={[styles.tile, { height, backgroundColor: product.band, padding: 0 }]}>
        <Logo width={40} color={colors.cream} />
      </View>
    );
  }
  return (
    <View style={[styles.tile, { height, backgroundColor: product.band }]}>
      <Logo width={64} color={colors.cream} />
      <Text style={styles.tileName}>{product.nameAr}</Text>
      {hasKcal(product) && (
        <Text style={styles.tileKcal}>
          {kcalText(product)} kcal{lineOf(product) === "chocolate" ? " / 10 g" : ""}
        </Text>
      )}
    </View>
  );
});

// «38 kcal» with its unit in Arabic underneath.
export function Kcal({ product, big }: { product: Product; big?: boolean }) {
  if (!hasKcal(product)) return null;
  return (
    <View style={{ alignItems: "flex-start" }}>
      <Text style={[styles.kcal, big && { fontSize: 34, lineHeight: 42 }]}>{kcalText(product)} kcal</Text>
      <T v="caption">{kcalUnitAr(product)}</T>
    </View>
  );
}

export function Price({ product, big }: { product: Product; big?: boolean }) {
  const catalog = useCatalog();
  if (product.comingSoon) return <T v="label">قريباً</T>;
  if (catalog.soldOut(product.slug)) return <T v="label">نفدت الكمية</T>;
  return (
    <T v={big ? "title" : "label"} style={{ color: colors.cocoa }}>
      {formatIQD(catalog.price(product))}
      {product.line === "chocolate" ? " للعبوة" : " للعلبة"}
    </T>
  );
}

export const AddToCart = memo(function AddToCart({ product, qty = 1, onAdded }: { product: Product; qty?: number; onAdded?: () => void }) {
  const { add } = useCartActions();
  const [added, setAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const catalog = useCatalog();
  if (!catalog.available(product.slug)) return null;
  return (
    <Button
      title={added ? "✓ انضافت للسلة" : "أضف إلى السلة"}
      kind={added ? "quiet" : "primary"}
      onPress={() => {
        tap();
        add(product.slug, qty);
        setAdded(true);
        onAdded?.();
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setAdded(false), 1400);
      }}
    />
  );
});

export function QtyStepper({ value, onChange, min = 1 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="زيادة"
        hitSlop={8}
        onPress={() => {
          tap();
          onChange(Math.min(20, value + 1));
        }}
        style={styles.stepBtn}
      >
        <Text style={styles.stepText}>+</Text>
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="نقصان"
        hitSlop={8}
        onPress={() => {
          tap();
          onChange(Math.max(min, value - 1));
        }}
        style={styles.stepBtn}
      >
        <Text style={styles.stepText}>−</Text>
      </Pressable>
    </View>
  );
}

// A product in a list: photo, name, calories, price, «add to cart». Tapping it opens the product.
// Names get two lines of room and the button sits at the bottom, so cards side by side line up.
export const ProductCard = memo(function ProductCard({ product, href }: { product: Product; href: string }) {
  return (
    <View style={styles.card}>
      <Link href={href as never} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={`${product.nameAr}: التفاصيل`} onPress={tap}>
          <ProductVisual product={product} height={170} />
          <View style={{ marginTop: space.md, gap: 2 }}>
            <T v="label" lines={2} style={styles.cardName}>
              {product.nameAr}
            </T>
            {hasKcal(product) && (
              <Text style={styles.cardKcal}>
                {kcalText(product)} kcal{lineOf(product) === "chocolate" ? " / 10 g" : ""}
              </Text>
            )}
            <Price product={product} />
          </View>
        </Pressable>
      </Link>
      <View style={{ flex: 1, minHeight: space.md }} />
      <AddToCart product={product} />
    </View>
  );
});

const styles = StyleSheet.create({
  tile: { width: "100%", borderRadius: radius.label, alignItems: "center", justifyContent: "center", gap: space.sm, padding: space.lg },
  tileName: { fontFamily: fonts.arSemi, fontSize: 15, lineHeight: 22, color: colors.cream, textAlign: "center" },
  tileKcal: { fontFamily: fonts.display, fontSize: 14, color: colors.cream, writingDirection: "ltr" },
  kcal: { fontFamily: fonts.displayMedium, fontSize: 22, lineHeight: 28, color: colors.ink, writingDirection: "ltr" },
  card: { flex: 1 },
  cardName: { minHeight: 44 },
  cardKcal: { fontFamily: fonts.display, fontSize: 14, color: colors.muted, writingDirection: "ltr" },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.cocoa,
    borderRadius: radius.control,
    height: 44,
    paddingHorizontal: space.sm,
    gap: space.sm,
  },
  stepBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  stepText: { fontSize: 22, color: colors.cocoa, fontFamily: fonts.ar },
  stepValue: { minWidth: 24, textAlign: "center", fontSize: 17, color: colors.ink, fontFamily: fonts.arSemi },
});
