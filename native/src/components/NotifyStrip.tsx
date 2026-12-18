// While notifications are off: a strip that stays on Home and the cart until they're on. A tap
// asks the phone (or opens its settings when it won't ask again). Never required (Apple 4.5.4).
// iPhone: about the offers only (Apple 3.2.2: no reward for turning them on). Android: the app
// gift waits for them, so the strip says so while the gift is still open.

import { Pressable, StyleSheet, Text } from "react-native";
import { useAuth } from "@/lib/auth";
import { appGiftRunning, giftNeedsPush } from "@/lib/orders";
import { askForPush, usePushState } from "@/lib/push";
import { colors, fonts, space } from "@/theme";
import { useAppGift } from "./GiftBanner";
import { tap } from "./ui";

// The words, shared with the pop-up on open (OpenPrompts).
export function notifyWords(withGift: boolean) {
  return withGift
    ? { title: "توصيل مجاني لطلبكم الأول 🎁", strip: "🎁 فعّلوا الإشعارات وخذوا توصيل مجاني لطلبكم الأول", body: "فعّلوا الإشعارات وتنطبق الهدية على طلبكم من التطبيق، وتوصلكم عروضنا وحالة طلباتكم أول بأول." }
    : { title: "لا تفوتكم عروضنا", strip: "🔔 فعّلوا الإشعارات حتى ما تفوتكم العروض", body: "فعّلوا الإشعارات حتى توصلكم عروض ÉLUE الجديدة وحالة طلباتكم أول بأول." };
}

export function useGiftWaitsForPush(): boolean {
  const gift = useAppGift();
  return giftNeedsPush && appGiftRunning(gift);
}

export function NotifyStrip({ style }: { style?: object }) {
  const auth = useAuth();
  const push = usePushState();
  const withGift = useGiftWaitsForPush();
  if (push !== "off" && push !== "denied") return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => (tap(), void askForPush(auth.status === "signedIn"))}
      style={({ pressed }) => [styles.strip, withGift && styles.gift, pressed && { opacity: 0.85 }, style]}
    >
      <Text style={[styles.text, withGift && { color: colors.cream }]}>{notifyWords(withGift).strip}</Text>
      <Text style={[styles.go, withGift && { color: colors.cream }]}>فعّلوا</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
    backgroundColor: colors.sand,
    borderRadius: 12,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
  },
  gift: { backgroundColor: colors.terracotta },
  text: { flex: 1, fontFamily: fonts.arSemi, fontSize: 14, color: colors.ink, writingDirection: "rtl" },
  go: { fontFamily: fonts.arBold, fontSize: 14, color: colors.terracotta },
});
