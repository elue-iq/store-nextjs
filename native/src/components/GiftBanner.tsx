// The app gift: free delivery on the first order, for 48 hours from the first open. Shows the time
// left; the server keeps the clock and applies it (lib/orders.ts). Hidden when used or expired.

import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { site } from "@shared/site";
import { appGiftRunning, currentAppGift, onAppGift, type AppGift } from "@/lib/orders";
import { T } from "@/components/ui";
import { colors, radius, space } from "@/theme";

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
    <View style={[styles.box, style]}>
      <T v="label" style={{ color: colors.cream }}>
        هديتكم: {site.appGift.title} على طلبكم الأول
      </T>
      <T v="small" style={{ color: colors.cream, writingDirection: "ltr" }}>
        {clock}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.terracotta, borderRadius: radius.label, paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.xs, alignItems: "center" },
});
