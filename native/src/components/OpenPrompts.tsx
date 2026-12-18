// What the app shows when it opens, one thing at a time:
// 1. the offer pop-up (/admin «العروض والإشعارات»): one picture, a tap opens its page; each offer
//    once per phone;
// 2. otherwise, while notifications are off: a short question to turn them on. Every time the app
//    opens (and when it comes back after half an hour), with «بعدين» always there: never required
//    (Apple 4.5.4). iPhone: about the offers only (Apple 3.2.2); Android: the app gift waits for them.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { AppState, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { gql } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { openLink } from "@/lib/links";
import { askForPush, checkPush } from "@/lib/push";
import { colors, fonts, siteImage, space } from "@/theme";
import { notifyWords, useGiftWaitsForPush } from "./NotifyStrip";
import { Button, Logo, T, tap } from "./ui";

type Promo = { id: string; image: string; link?: string | null; active: boolean; startsAt?: string | null; endsAt?: string | null; createdAt: string };

const SEEN = "elue.promos.seen";
const AGAIN_MS = 30 * 60 * 1000; // back in the app after this long: ask again

const seenKey = (p: Promo) => `${p.id}|${p.image}`;

// The newest offer that is on now and this phone hasn't seen (null when none, or offline).
async function nextPromo(): Promise<Promo | null> {
  try {
    const d = await gql<{ listPromos: { items: Promo[] } }>(
      `query { listPromos(limit: 100, filter: { active: { eq: true } }) { items { id image link active startsAt endsAt createdAt } } }`,
      {},
      "key",
    );
    const now = Date.now();
    const seen: string[] = JSON.parse((await AsyncStorage.getItem(SEEN)) ?? "[]");
    const on = (d.listPromos?.items ?? [])
      .filter((p) => p && p.active && p.image && (!p.startsAt || Date.parse(p.startsAt) <= now) && (!p.endsAt || Date.parse(p.endsAt) > now))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const p = on[0];
    if (!p || seen.includes(seenKey(p))) return null;
    // Shown only once the picture is here (no empty box).
    return (await Image.prefetch(siteImage(p.image)).catch(() => false)) ? p : null;
  } catch {
    return null;
  }
}

async function markSeen(p: Promo) {
  try {
    const seen: string[] = JSON.parse((await AsyncStorage.getItem(SEEN)) ?? "[]");
    await AsyncStorage.setItem(SEEN, JSON.stringify([...seen.filter((x) => x !== seenKey(p)), seenKey(p)].slice(-50)));
  } catch {}
}

export function OpenPrompts() {
  const auth = useAuth();
  const [promo, setPromo] = useState<Promo | null>(null);
  const [ask, setAsk] = useState(false);
  const lastShown = useRef(0);
  const busy = useRef(false);
  const signedIn = auth.status === "signedIn";

  async function onOpen() {
    if (busy.current || Date.now() - lastShown.current < AGAIN_MS) return;
    busy.current = true;
    try {
      const p = await nextPromo();
      if (p) {
        lastShown.current = Date.now();
        await markSeen(p);
        setPromo(p);
        return;
      }
      const s = await checkPush();
      if (s === "off" || s === "denied") {
        lastShown.current = Date.now();
        setAsk(true);
      }
    } finally {
      busy.current = false;
    }
  }

  // On open (once sign-in is known) and when the app comes back.
  useEffect(() => {
    if (auth.status === "loading") return;
    const t = setTimeout(() => void onOpen(), 700);
    const sub = AppState.addEventListener("change", (a) => a === "active" && void onOpen());
    return () => (clearTimeout(t), sub.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.status === "loading"]);

  return (
    <>
      <PromoModal promo={promo} onClose={() => setPromo(null)} />
      <NotifyModal
        visible={ask && !promo}
        onClose={async (yes) => {
          setAsk(false);
          if (yes) await askForPush(signedIn).catch(() => undefined);
        }}
      />
    </>
  );
}

function PromoModal({ promo, onClose }: { promo: Promo | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const [ratio, setRatio] = useState(0.8);
  const w = Math.min(width - space.xl * 2, 420);
  const h = Math.min(w / ratio, height * 0.72);
  return (
    <Modal visible={!!promo} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {promo ? (
          <View style={{ width: w }}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="العرض"
              onPress={() => {
                tap();
                onClose();
                setTimeout(() => openLink(promo.link || "/"), 250);
              }}
            >
              <Image
                source={{ uri: siteImage(promo.image) }}
                style={{ width: w, height: h, borderRadius: 18, backgroundColor: colors.sand }}
                contentFit="cover"
                onLoad={(e) => e.source.width && e.source.height && setRatio(e.source.width / e.source.height)}
              />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" hitSlop={12} onPress={onClose} style={styles.close}>
              <Text style={styles.closeX}>✕</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function NotifyModal({ visible, onClose }: { visible: boolean; onClose: (yes: boolean) => void }) {
  const words = notifyWords(useGiftWaitsForPush());
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onClose(false)}>
      <View style={[styles.backdrop, { padding: space.xl }]}>
        <View style={styles.sheet}>
          <Logo width={84} />
          <T v="title" style={{ textAlign: "center", marginTop: space.md }}>
            {words.title}
          </T>
          <T v="small" style={{ textAlign: "center" }}>
            {words.body}
          </T>
          <Button title="فعّلوا الإشعارات" onPress={() => onClose(true)} style={{ alignSelf: "stretch", marginTop: space.lg }} />
          <Button title="بعدين" kind="quiet" onPress={() => onClose(false)} style={{ alignSelf: "stretch" }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(59,42,35,0.45)", alignItems: "center", justifyContent: "center" },
  sheet: { alignSelf: "stretch", backgroundColor: colors.cream, borderRadius: 20, padding: space.xl, alignItems: "center", gap: space.sm, direction: "rtl" },
  close: {
    position: "absolute",
    top: -14,
    left: -14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.cream,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  closeX: { fontFamily: fonts.arBold, fontSize: 16, color: colors.ink },
});
