// Home: the hero, the truffles, the chocolate, why ÉLUE, and how delivery works.
// The same words as the website's home page.

import { Image } from "expo-image";
import { router } from "expo-router";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chocolates, hasKcal, kcalText, sharedPoints, truffles } from "@shared/products";
import { deliverySteps } from "@shared/site";
import { GiftBanner } from "@/components/GiftBanner";
import { ProductCard } from "@/components/product";
import { Button, Card, Logo, T } from "@/components/ui";
import { catalogStatus, useCatalog } from "@/lib/catalog";
import { isTestBackend } from "@/lib/config";
import { colors, fonts, siteImage, space } from "@/theme";

export default function Home() {
  const insets = useSafeAreaInsets();
  const catalog = useCatalog();
  const onSale = (list: typeof truffles) => list.filter((p) => !p.comingSoon && catalog.listed(p.slug));

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream }}>
    {/* «automatic»: starts below the clock and ends above the tab bar. */}
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: space.xxxl }} contentInsetAdjustmentBehavior="automatic">
      {/* iPhone moves the page below the clock itself («automatic»); Android needs the room added. */}
      <View style={[styles.top, { paddingTop: space.sm + (Platform.OS === "android" ? insets.top : 0) }]}>
        <Logo width={92} />
        {/* Which backend this build talks to, so a test build is never mistaken for the real app. */}
        {isTestBackend ? <Text style={styles.testTag}>نسخة تجريبية · TEST · {catalogStatus}</Text> : null}
      </View>
      <GiftBanner style={{ marginHorizontal: space.lg, marginBottom: space.md }} />

      <Image
        source={{ uri: siteImage("/hero/truffle-fork.jpg") }}
        style={styles.heroImg}
        contentFit="cover"
        transition={300}
        accessibilityLabel="ترافل ÉLUE بالشوكولاتة الداكنة على شوكة"
      />
      <View style={styles.hero}>
        <T v="h1" style={styles.heroTitle}>
          سعرات قليلة ومتعة أكبر
        </T>
        <T v="body" style={styles.heroLede}>
          أول براند عراقي جوكلت ترافلز بدون سكر مضاف.
        </T>
        <Button title="اطلب الان" kind="light" onPress={() => router.navigate("/flavors")} style={{ marginTop: space.lg, alignSelf: "flex-start" }} />
        <View style={styles.kcalList}>
          {onSale(truffles).filter(hasKcal).map((p) => (
            <View key={p.slug} style={styles.kcalRow}>
              <Text style={styles.kcalName}>{p.nameEn}</Text>
              <Text style={styles.kcalNum}>{kcalText(p)} kcal</Text>
            </View>
          ))}
        </View>
      </View>

      <Section title="النكهات">
        <Grid items={onSale(truffles)} />
        <Button title="السعرات والمكونات لكل نكهة" kind="quiet" onPress={() => router.navigate("/flavors")} style={{ marginTop: space.xl }} />
      </Section>

      {onSale(chocolates).length ? (
        <Section title="شوكولاتة">
          <Grid items={onSale(chocolates)} />
        </Section>
      ) : null}

      <Section>
        <T v="body">بدأت قصة الترافل بفرنسا قبل أكثر من 100 سنة، وانتشرت بسبب قوامها اللي يذوب بالفم.</T>
        <T v="body" style={{ marginTop: space.sm }}>
          وبـ ÉLUE عدنا تعريف هاي اللذّة على طريقتنا، فجمعنا الطعم الغني والقوام الكريمي مع السعرات المحسوبة.
        </T>
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          {sharedPoints.map((pt) => (
            <T key={pt} v="label">
              • {pt}
            </T>
          ))}
        </View>
      </Section>

      <Section>
        <Card style={{ backgroundColor: colors.sage }}>
          <T v="h2">بكل فخر!</T>
          <T v="title" style={{ marginTop: space.xs }}>
            الترافل يتلف برّا الثلاجة… بس ليش؟
          </T>
          <T v="body" style={{ marginTop: space.sm }}>
            لأن ما بيه سكر مضاف، ولا دهون، ولا مواد حافظة، وهي نفسها الأشياء اللي تخلّي الأكل يصمد برّا الثلاجة.
          </T>
        </Card>
      </Section>

      <Section title="شلون يوصلكم طلبكم">
        {deliverySteps.map((s, i) => (
          <View key={s.title} style={styles.step}>
            <View style={styles.stepNum}>
              <Text style={styles.stepNumText}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <T v="label">{s.title}</T>
              <T v="small">{s.text}</T>
            </View>
          </View>
        ))}
      </Section>
    </ScrollView>
    {/* Cream behind the clock and battery, so the page never scrolls under them. */}
    <View pointerEvents="none" style={[styles.statusCover, { height: insets.top }]} />
    </View>
  );
}

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? <T v="h2" style={{ marginBottom: space.lg }}>{title}</T> : null}
      {children}
    </View>
  );
}

function Grid({ items }: { items: typeof truffles }) {
  return (
    <View style={styles.grid}>
      {items.map((p) => (
        <View key={p.slug} style={styles.cell}>
          <ProductCard product={p} href={`/product/${p.slug}`} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  testTag: { fontFamily: fonts.arSemi, fontSize: 12, color: colors.terracotta, marginTop: 4 },
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  statusCover: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: colors.cream },
  top: { alignItems: "center", paddingBottom: space.md, backgroundColor: colors.cream },
  heroImg: { width: "100%", height: 300, backgroundColor: colors.hero },
  hero: { backgroundColor: colors.hero, padding: space.xl, paddingBottom: space.xxl },
  heroTitle: { color: colors.cream, fontSize: 34, lineHeight: 48 },
  heroLede: { color: colors.cream, marginTop: space.sm, opacity: 0.95 },
  kcalList: { marginTop: space.xl, gap: space.sm },
  kcalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(245,239,230,0.4)",
    paddingBottom: space.sm,
  },
  kcalName: { fontFamily: fonts.display, fontSize: 16, color: colors.cream },
  kcalNum: { fontFamily: fonts.displayMedium, fontSize: 16, color: colors.cream },
  section: { paddingHorizontal: space.lg, paddingTop: space.xxl },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: space.xl },
  cell: { width: "47.5%" },
  step: { flexDirection: "row", gap: space.md, alignItems: "flex-start", marginBottom: space.lg },
  stepNum: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.terracotta, alignItems: "center", justifyContent: "center" },
  stepNumText: { color: colors.cream, fontFamily: fonts.arBold, fontSize: 15 },
});
