// Small building blocks used on every screen: text in ÉLUE's fonts, buttons, the logo.

import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { LOGO_PATH, LOGO_VIEWBOX } from "@shared/brand-mark";
import { colors, fonts, radius, space } from "@/theme";

type Variant = "body" | "small" | "caption" | "title" | "h1" | "h2" | "label";

const variants: Record<Variant, TextStyle> = {
  body: { fontFamily: fonts.ar, fontSize: 16, lineHeight: 26, color: colors.ink },
  small: { fontFamily: fonts.ar, fontSize: 14, lineHeight: 22, color: colors.muted },
  caption: { fontFamily: fonts.ar, fontSize: 12, lineHeight: 18, color: colors.muted },
  label: { fontFamily: fonts.arSemi, fontSize: 15, lineHeight: 22, color: colors.ink },
  title: { fontFamily: fonts.arSemi, fontSize: 18, lineHeight: 28, color: colors.ink },
  h2: { fontFamily: fonts.arBold, fontSize: 24, lineHeight: 36, color: colors.ink },
  h1: { fontFamily: fonts.arBold, fontSize: 32, lineHeight: 46, color: colors.ink },
};

// Arabic text. Its alignment follows the right-to-left layout (no textAlign: React Native flips
// left/right in RTL, so a fixed "right" would end up on the left). `en` = an English name or
// number (Bodoni, left-to-right).
export function T({
  v = "body",
  en,
  style,
  children,
  lines,
}: {
  v?: Variant;
  en?: boolean;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  lines?: number;
}) {
  return (
    <Text
      numberOfLines={lines}
      style={[
        variants[v],
        en ? { fontFamily: fonts.display, writingDirection: "ltr" } : { writingDirection: "rtl" },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function tap() {
  if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function Button({
  title,
  onPress,
  kind = "primary",
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: "primary" | "quiet" | "light";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        kind === "primary" && styles.btnPrimary,
        kind === "quiet" && styles.btnQuiet,
        kind === "light" && styles.btnLight,
        disabled && { opacity: 0.45 },
        pressed && { opacity: 0.8, transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      <Text
        style={[
          styles.btnText,
          kind === "primary" && { color: colors.cream },
          kind === "quiet" && { color: colors.terracotta },
          kind === "light" && { color: colors.hero },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

// The ÉLUE wordmark (the same outline as the website's logo).
export function Logo({ width = 96, color = colors.terracotta }: { width?: number; color?: string }) {
  const { x, y, width: w, height: h } = LOGO_VIEWBOX;
  return (
    <Svg width={width} height={(width * h) / w} viewBox={`${x} ${y} ${w} ${h}`} accessibilityLabel="ÉLUE">
      <Path fill={color} fillRule="evenodd" d={LOGO_PATH} />
    </Svg>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: space.lg }} />;
}

// A pill to pick one of a few options (categories, delivery times).
export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.8 }]}
    >
      <Text style={[styles.chipText, on && { color: colors.cream }]}>{label}</Text>
    </Pressable>
  );
}

// Anything tappable that should feel like an app: a small press-in and a light haptic.
export function Tappable({
  onPress,
  children,
  style,
  label,
}: {
  onPress: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [style, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}
    >
      {children}
    </Pressable>
  );
}

// A row in a list (settings, account): title, optional detail, an arrow.
export function ListRow({ title, detail, onPress, danger, last }: { title: string; detail?: string; onPress: () => void; danger?: boolean; last?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && { backgroundColor: colors.sand }]}
    >
      <Text style={[styles.rowTitle, danger && { color: colors.error }]}>{title}</Text>
      {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      {!danger ? <Text style={styles.rowArrow}>‹</Text> : null}
    </Pressable>
  );
}

// A white group of list rows, like iOS Settings.
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.group, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  chip: { height: 36, paddingHorizontal: space.lg, borderRadius: radius.control, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: colors.cocoa, borderColor: colors.cocoa },
  chipText: { fontFamily: fonts.arSemi, fontSize: 14, color: colors.ink },
  group: { backgroundColor: colors.white, borderRadius: 12, overflow: "hidden" },
  row: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rowTitle: { flex: 1, fontFamily: fonts.ar, fontSize: 16, color: colors.ink, writingDirection: "rtl" },
  rowDetail: { fontFamily: fonts.ar, fontSize: 14, color: colors.muted },
  rowArrow: { fontSize: 22, color: colors.sandDeep, marginTop: -2 },
  btn: {
    minHeight: 50,
    borderRadius: radius.control,
    paddingHorizontal: space.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: { backgroundColor: colors.terracotta },
  btnQuiet: { borderWidth: 1, borderColor: colors.terracotta, backgroundColor: "transparent" },
  btnLight: { backgroundColor: colors.cream },
  btnText: { fontFamily: fonts.arSemi, fontSize: 16, lineHeight: 24 },
  card: {
    backgroundColor: colors.paper,
    borderRadius: radius.label,
    padding: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
});
