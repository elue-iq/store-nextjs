// The app gift: free delivery on the first order, for 48 hours from the first open. A slim strip
// with the time left; the server keeps the clock and applies it (lib/orders.ts). Hidden when used
// or expired.

import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { appGiftRunning, currentAppGift, onAppGift, type AppGift } from "@/lib/orders";
import { colors, fonts, space } from "@/theme";

const pad = (n: number) => String(n).padStart(2, "0");

export function GiftBanner({ style }: { style?: object }) {
  const [gift, setGift] = useState<AppGift | null>(currentAppGift());
  const [now, setNow] = useState(Date.now());
  useEffect(() => onAppGift(() => setGift(currentAppGift())), []);
  const running = appGiftRunning(gift);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (!appGiftRunning(gift) || Date.parse(gift.endsAt) <= now) return null;
  const left = Math.max(0, Math.floor((Date.parse(gift.endsAt) - now) / 1000));
  const clock = `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`;
  return (
    <View style={[styles.strip, style]}>
      <Text style={styles.text}>🎁 توصيل مجاني لطلبكم الأول</Text>
      <Text style={styles.clock}>{clock}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.terracotta, borderRadius: 12, paddingVertical: space.sm, paddingHorizontal: space.md },
  text: { fontFamily: fonts.arSemi, fontSize: 14, color: colors.cream, writingDirection: "rtl" },
  clock: { fontFamily: fonts.arSemi, fontSize: 14, color: colors.cream, writingDirection: "ltr", fontVariant: ["tabular-nums"] },
});
