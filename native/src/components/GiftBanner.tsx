// The app gift: free delivery on the first order, for 48 hours from the first open. A slim strip
// with the time left; the server keeps the clock and applies it (lib/orders.ts). Hidden when used
// or expired. On Android it needs notifications on: until then NotifyStrip asks for them instead.

import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { appGiftRunning, currentAppGift, giftNeedsPush, onAppGift, type AppGift } from "@/lib/orders";
import { usePushState } from "@/lib/push";
import { colors, fonts, space } from "@/theme";

const pad = (n: number) => String(n).padStart(2, "0");

// The gift as this phone sees it (shared with NotifyStrip and the open pop-up).
export function useAppGift(): AppGift | null {
  const [gift, setGift] = useState<AppGift | null>(currentAppGift());
  useEffect(() => onAppGift(() => setGift(currentAppGift())), []);
  return gift;
}

export function GiftBanner({ style }: { style?: object }) {
  const gift = useAppGift();
  const push = usePushState();
  const [now, setNow] = useState(Date.now());
  const running = appGiftRunning(gift) && (!giftNeedsPush || push === "on");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (!running || !gift?.endsAt || Date.parse(gift.endsAt) <= now) return null;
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
