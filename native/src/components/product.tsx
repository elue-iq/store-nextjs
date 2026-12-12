// Product pieces: the photo (or a drawn tile for products without one), the price, the
// «add to cart» button with its quantity, and the product card used in lists.

import { Image } from "expo-image";
import { Link } from "expo-router";
import { memo, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { hasKcal, kcalText, kcalUnitAr, lineOf, type Product } from "@shared/products";
import { formatIQD } from "@shared/site";
import { useCart, useCartActions } from "@/lib/cart";
import { colors, fonts, radius, siteImage, space } from "@/theme";
import { Button, Logo, T, tap } from "./ui";
import { useCatalog } from "@/lib/catalog";

export const ProductVisual = memo(function ProductVisual({ product, height = 180 }: { product: Product; height?: number | "100%" }) {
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
  if (typeof height === "number" && height <= 96) {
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

export function Price({ product, big, short }: { product: Product; big?: boolean; short?: boolean }) {
  const catalog = useCatalog();
  if (product.comingSoon) return <T v="label">قريباً</T>;
  if (catalog.soldOut(product.slug)) return <T v="label">نفدت الكمية</T>;
  return (
    <T v={big ? "title" : "label"} style={{ color: colors.cocoa }}>
      {formatIQD(catalog.price(product))}
      {short ? "" : product.line === "chocolate" ? " للعبوة" : " للعلبة"}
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
        <Sign plus color={colors.cocoa} size={14} />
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
        <Sign color={colors.cocoa} size={14} />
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

// A plus or minus drawn as bars, so it is exactly centred (text glyphs sit off-centre).
function Sign({ plus, color, size = 12 }: { plus?: boolean; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", width: size, height: 2, borderRadius: 1, backgroundColor: color }} />
      {plus ? <View style={{ position: "absolute", width: 2, height: size, borderRadius: 1, backgroundColor: color }} /> : null}
    </View>
  );
}

// The shop's product tile: photo with a «+» on it (it turns into − 1 + once in the cart), the
// name, calories and price. Tapping the photo or name opens the product.
export function ProductTile({ product, href }: { product: Product; href: string }) {
  const cart = useCart();
  const catalog = useCatalog();
  const qty = cart.lines.find((l) => l.slug === product.slug)?.qty ?? 0;
  const can = catalog.available(product.slug);
  return (
    <View style={styles.tileBox}>
      <Link href={href as never} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={`${product.nameAr}: التفاصيل`} onPress={tap} style={({ pressed }) => pressed && { opacity: 0.9 }}>
          <View style={{ aspectRatio: 1 }}>
            <ProductVisual product={product} height="100%" />
          </View>
          <View style={{ marginTop: space.sm, gap: 1 }}>
            <T v="label" lines={1}>
              {product.nameAr}
            </T>
            <View style={styles.tileMeta}>
              <Price product={product} short />
              {hasKcal(product) && (
                <Text style={styles.cardKcal}>
                  {kcalText(product)} kcal{lineOf(product) === "chocolate" ? "/10g" : ""}
                </Text>
              )}
            </View>
          </View>
        </Pressable>
      </Link>
      {can ? (
        <View style={styles.tileAction}>
          {qty ? (
            <View style={styles.mini}>
              <Pressable accessibilityLabel="زيادة" hitSlop={6} onPress={() => (tap(), cart.setQty(product.slug, qty + 1))} style={styles.miniBtn}>
                <Sign plus color={colors.cream} size={11} />
              </Pressable>
              <Text style={styles.miniQty}>{qty}</Text>
              <Pressable accessibilityLabel="نقصان" hitSlop={6} onPress={() => (tap(), cart.setQty(product.slug, qty - 1))} style={styles.miniBtn}>
                <Sign color={colors.cream} size={11} />
              </Pressable>
            </View>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={`أضف ${product.nameAr} إلى السلة`} hitSlop={6} onPress={() => (tap(), cart.add(product.slug, 1))} style={({ pressed }) => [styles.plus, pressed && { transform: [{ scale: 0.92 }] }]}>
              <Sign plus color={colors.cocoa} size={14} />
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tileBox: { flex: 1 },
  tileMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.xs },
  tileAction: { position: "absolute", top: space.sm, left: space.sm },
  plus: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  plusText: { fontSize: 24, lineHeight: 28, color: colors.cocoa, fontFamily: fonts.arSemi },
  mini: { flexDirection: "row", alignItems: "center", height: 36, borderRadius: 18, backgroundColor: colors.cocoa, paddingHorizontal: 4 },
  miniBtn: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  miniText: { fontSize: 20, lineHeight: 24, color: colors.cream, fontFamily: fonts.arSemi },
  // The system font for the number: Cairo's digits sit high in a small pill.
  miniQty: { minWidth: 18, textAlign: "center", fontSize: 15, fontWeight: "600", lineHeight: 18, color: colors.cream, fontVariant: ["tabular-nums"] },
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
  stepValue: { minWidth: 24, textAlign: "center", fontSize: 17, fontWeight: "600", lineHeight: 21, color: colors.ink, fontVariant: ["tabular-nums"] },
});
