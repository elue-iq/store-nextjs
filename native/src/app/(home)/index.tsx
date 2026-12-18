// Home = the shop: a compact header with the cart, a short brand banner, the gift strip, the
// category chips (ترافل / شوكولاتة) and the products as a tight grid with «+» on each photo.
// The brand story lives in small cards at the bottom (tap → a sheet).

import { Image } from "expo-image";
import Svg, { Path } from "react-native-svg";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chocolates, truffles, type Product } from "@shared/products";
import { GiftBanner } from "@/components/GiftBanner";
import { NotifyStrip } from "@/components/NotifyStrip";
import { ProductTile } from "@/components/product";
import { Chip, Logo, T, Tappable, tap } from "@/components/ui";
import { catalogStatus, loadCatalog, useCatalog } from "@/lib/catalog";
import { useCart } from "@/lib/cart";
import { isTestBackend } from "@/lib/config";
import { INFO } from "@/lib/info";
import { colors, fonts, siteImage, space } from "@/theme";

export default function Home() {
  const insets = useSafeAreaInsets();
  const catalog = useCatalog();
  const cart = useCart();
  const shown = (list: Product[]) => list.filter((p) => catalog.listed(p.slug) && !p.comingSoon);
  const [line, setLine] = useState<"truffle" | "chocolate">("truffle");
  // A notification or the offer pop-up can open Home on a category (lib/links.ts).
  const asked = useLocalSearchParams<{ line?: string }>().line;
  useEffect(() => {
    if (asked === "truffle" || asked === "chocolate") setLine(asked);
  }, [asked]);
  // The categories, in a row you can swipe (more lines can be added later without changing the layout).
  const lines = [
    { id: "truffle" as const, label: "ترافل", list: truffles },
    { id: "chocolate" as const, label: "شوكولاتة", list: chocolates },
  ].filter((l) => shown(l.list).length > 0);
  const [refreshing, setRefreshing] = useState(false);
  const current = lines.find((l) => l.id === line) ?? lines[0];
  const items = current ? shown(current.list) : [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream }}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ paddingBottom: space.xxl }}
        contentInsetAdjustmentBehavior="automatic"
        stickyHeaderIndices={[1]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.terracotta}
            onRefresh={async () => {
              setRefreshing(true);
              await loadCatalog();
              setRefreshing(false);
            }}
          />
        }
      >
        {/* 0: header (logo + cart) */}
        <View style={[styles.header, { paddingTop: space.sm + (Platform.OS === "android" ? insets.top : 0) }]}>
          <View>
            <Logo width={76} />
            {isTestBackend ? <Text style={styles.testTag}>TEST · {catalogStatus}</Text> : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`السلة: ${cart.count}`} hitSlop={8} onPress={() => (tap(), router.navigate("/cart"))} style={styles.cartBtn}>
            <BagIcon />
            {cart.count > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{cart.count}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>

        {/* 1: sticky — the categories */}
        {/* The sticky header replaces its child's own style, so the row sits one level inside. */}
        <View style={{ backgroundColor: colors.cream }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {lines.map((l) => (
              <Chip key={l.id} label={l.label} on={current?.id === l.id} onPress={() => setLine(l.id)} />
            ))}
          </ScrollView>
        </View>

        {/* The brand banner: compact, the product first. */}
        <View style={styles.pad}>
          <View style={styles.hero}>
            <View style={styles.heroText}>
              <Text style={styles.heroTitle}>سعرات قليلة{"\n"}ومتعة أكبر</Text>
              <Text style={styles.heroSub}>ترافل بدون سكر مضاف</Text>
            </View>
            <Image source={{ uri: siteImage("/hero/truffle-fork.jpg") }} style={styles.heroImg} contentFit="cover" accessibilityLabel="ترافل ÉLUE" />
          </View>
          <GiftBanner style={{ marginTop: space.md }} />
          <NotifyStrip style={{ marginTop: space.md }} />
        </View>

        <View style={[styles.pad, styles.grid]}>
          {items.map((p) => (
            <View key={p.slug} style={styles.cell}>
              <ProductTile product={p} href={`/product/${p.slug}`} />
            </View>
          ))}
        </View>

        <T v="title" style={[styles.pad, { marginTop: space.xl }]}>
          عن ÉLUE
        </T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
          {INFO.map((i) => (
            <Tappable key={i.id} label={i.title} onPress={() => router.push(`/info/${i.id}`)} style={styles.infoCard}>
              <Text style={styles.infoTitle}>{i.title}</Text>
              <Text style={styles.infoTeaser} numberOfLines={2}>
                {i.teaser}
              </Text>
              <Text style={styles.infoMore}>اقرأ ←</Text>
            </Tappable>
          ))}
        </ScrollView>
      </ScrollView>
      {/* Cream behind the clock and battery, so the page never scrolls under them. */}
      <View pointerEvents="none" style={[styles.statusCover, { height: insets.top }]} />
    </View>
  );
}

// A shopping bag outline, the same on iPhone and Android.
function BagIcon() {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 7.5h14l-1.1 12.1a1.6 1.6 0 0 1-1.6 1.4H7.7a1.6 1.6 0 0 1-1.6-1.4L5 7.5z" />
      <Path d="M9 10V6.5a3 3 0 0 1 6 0V10" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  statusCover: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colors.cream },
  pad: { paddingHorizontal: space.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.lg, paddingBottom: space.sm, backgroundColor: colors.cream },
  testTag: { fontFamily: fonts.arSemi, fontSize: 10, color: colors.terracotta, marginTop: 2 },
  cartBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.terracotta, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  // Numbers in the system font: Cairo's digits sit off-centre in small circles.
  badgeText: { color: colors.cream, fontSize: 11, fontWeight: "700", lineHeight: 13, fontVariant: ["tabular-nums"] },
  chips: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  hero: { flexDirection: "row", height: 140, borderRadius: 16, overflow: "hidden", backgroundColor: colors.hero, marginTop: space.xs },
  heroText: { flex: 1, padding: space.lg, justifyContent: "center", gap: space.xs },
  heroTitle: { fontFamily: fonts.arBold, fontSize: 20, lineHeight: 30, color: colors.cream, writingDirection: "rtl" },
  heroSub: { fontFamily: fonts.ar, fontSize: 13, color: colors.cream, opacity: 0.9, writingDirection: "rtl" },
  heroImg: { width: 140, height: "100%" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: space.xl, marginTop: space.lg },
  cell: { width: "48%" },
  cards: { gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md },
  infoCard: { width: 180, padding: space.lg, borderRadius: 14, backgroundColor: colors.paper, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, gap: space.xs },
  infoTitle: { fontFamily: fonts.arBold, fontSize: 15, color: colors.ink, writingDirection: "rtl" },
  infoTeaser: { fontFamily: fonts.ar, fontSize: 13, lineHeight: 20, color: colors.muted, writingDirection: "rtl" },
  infoMore: { fontFamily: fonts.arSemi, fontSize: 13, color: colors.terracotta, marginTop: space.xs, writingDirection: "rtl" },
});
