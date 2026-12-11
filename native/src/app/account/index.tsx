// «حسابي»: sign-in; signed in: my orders with their status, notifications on/off, sign out and
// delete the account (Apple 5.1.1(v)); always: how to reach ÉLUE and the privacy policy.

import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from "react-native";
import { slotText } from "@shared/delivery-slot";
import { formatIraqiMobile } from "@shared/phone";
import { formatIQD, site } from "@shared/site";
import { Login } from "@/components/Login";
import { Button, Card, Divider, T, tap } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { deleteMyAccount, myOrders, OPEN, STATUS_AR, type Order } from "@/lib/orders";
import { pushState, turnOff, turnOn, type PushState } from "@/lib/push";
import { colors, SITE, space } from "@/theme";

export default function Account() {
  const auth = useAuth();
  const params = useLocalSearchParams<{ order?: string }>();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const signedIn = auth.status === "signedIn";

  const load = useCallback(async () => {
    if (!signedIn) return setOrders(null);
    try {
      setOrders(await myOrders(auth.owner));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [signedIn, auth.owner]);

  // Statuses change during the day: reload whenever the tab is shown.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(() => {
    if (params.order) setOpenId(params.order);
  }, [params.order]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      refreshControl={
        signedIn ? (
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.terracotta}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        ) : undefined
      }
    >
      {auth.status === "loading" ? (
        <ActivityIndicator color={colors.terracotta} style={{ marginTop: space.xxl }} />
      ) : !signedIn ? (
        <Login intro="برقم الواتساب، حتى تتابعون طلباتكم. يوصلكم رمز من 4 أرقام على واتساب." />
      ) : (
        <View style={{ gap: space.lg }}>
          <View>
            <T v="caption">مسجّلين برقم</T>
            <T v="title" en>
              {`\u202A${formatIraqiMobile(auth.phone)}\u202C`}
            </T>
          </View>

          <T v="h2">طلباتي</T>
          {orders === null && !failed ? (
            <ActivityIndicator color={colors.terracotta} />
          ) : failed ? (
            <Card>
              <T v="small">ما كدرنا نجيب الطلبات هسه. اسحبوا الصفحة لتحت حتى تتحدّث.</T>
            </Card>
          ) : !orders?.length ? (
            <Card style={{ gap: space.md }}>
              <T v="small">ما عدكم طلبات بعد.</T>
              <Button title="شوفوا النكهات" onPress={() => router.navigate("/flavors")} />
            </Card>
          ) : (
            <>
              {(all ? orders : orders.slice(0, 3)).map((o) => (
                <OrderCard key={o.id} order={o} open={openId === o.orderNumber} onToggle={() => setOpenId(openId === o.orderNumber ? null : o.orderNumber)} />
              ))}
              {orders.length > 3 ? (
                <Button title={all ? "أقل" : `كل الطلبات (${orders.length})`} kind="quiet" onPress={() => setAll(!all)} />
              ) : null}
            </>
          )}

          <Notifications signedIn />
          <AccountActions />
        </View>
      )}

      <View style={{ marginTop: space.xxl, gap: space.md }}>
        <T v="title">تواصلوا ويانا</T>
        <Button title={`واتساب \u202A${site.whatsappDisplay}\u202C`} kind="quiet" onPress={() => Linking.openURL(`https://wa.me/${site.whatsappNumber}`)} />
        <Button title={`إنستغرام \u202A${site.instagramHandle}\u202C`} kind="quiet" onPress={() => Linking.openURL(site.instagramUrl)} />
        <Button title="سياسة الخصوصية" kind="quiet" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)} />
      </View>

    </ScrollView>
  );
}

function OrderCard({ order: o, open, onToggle }: { order: Order; open: boolean; onToggle: () => void }) {
  const active = OPEN.includes(o.status);
  const paidLines = o.items.filter((i) => !i.gift);
  const gifts = o.items.filter((i) => i.gift);
  const slot = slotText(o);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`طلب ${o.orderNumber}: ${STATUS_AR[o.status]}`}
      onPress={() => {
        tap();
        onToggle();
      }}
    >
      <Card style={[{ gap: space.xs }, active && { borderColor: colors.terracotta, borderWidth: 1 }]}>
        <View style={styles.row}>
          <T v="label" en>
            {o.orderNumber}
          </T>
          <View style={[styles.status, active ? { backgroundColor: colors.terracotta } : o.status === "CANCELLED" ? { backgroundColor: colors.sand } : { backgroundColor: colors.sage }]}>
            <T v="caption" style={{ color: active ? colors.cream : colors.ink }}>
              {STATUS_AR[o.status]}
            </T>
          </View>
        </View>
        <T v="caption">{new Intl.DateTimeFormat("ar-IQ", { timeZone: "Asia/Baghdad", dateStyle: "medium", timeStyle: "short" }).format(new Date(o.createdAt))}</T>
        {open ? (
          <View style={{ gap: 2, marginTop: space.sm }}>
            {paidLines.map((i) => (
              <View key={i.slug} style={styles.row}>
                <T v="small" style={{ flex: 1 }}>
                  {i.nameAr} × {i.qty}
                </T>
                <T v="small">{formatIQD(i.price * i.qty)}</T>
              </View>
            ))}
            {gifts.map((i) => (
              <T key={`g-${i.slug}`} v="small">
                هدية: {i.nameAr} × {i.qty}
              </T>
            ))}
            <Divider />
            <View style={styles.row}>
              <T v="small">التوصيل</T>
              <T v="small">{o.freeDelivery ? "مجاني" : formatIQD(site.deliveryFee)}</T>
            </View>
            <View style={styles.row}>
              <T v="label">المجموع</T>
              <T v="label">{formatIQD(o.total + (o.freeDelivery ? 0 : site.deliveryFee))}</T>
            </View>
            <T v="caption" style={{ marginTop: space.sm }}>
              {[o.province, o.area, o.address].filter(Boolean).join("، ")}
            </T>
            {slot ? <T v="caption">موعد التوصيل: {slot}</T> : null}
            {active ? (
              <Button
                title="عندكم سؤال؟ راسلونا"
                kind="quiet"
                style={{ marginTop: space.md }}
                onPress={() => Linking.openURL(`https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(`مرحبا، بخصوص طلبي ${o.orderNumber}`)}`)}
              />
            ) : null}
          </View>
        ) : (
          <T v="caption">
            {o.items.reduce((n, i) => n + i.qty, 0)} علبة · {formatIQD(o.total + (o.freeDelivery ? 0 : site.deliveryFee))}
          </T>
        )}
      </Card>
    </Pressable>
  );
}

// Notifications: on or off whenever the customer wants (never needed for anything).
function Notifications({ signedIn }: { signedIn: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  useFocusEffect(
    useCallback(() => {
      void pushState().then(setState);
    }, []),
  );
  if (!state || state === "unsupported") return null;
  return (
    <Card style={{ gap: space.sm }}>
      <View style={styles.row}>
        <T v="title" style={{ flex: 1 }}>
          الإشعارات
        </T>
        <Switch
          value={state === "on"}
          trackColor={{ true: colors.terracotta, false: colors.sandDeep }}
          accessibilityLabel="الإشعارات"
          onValueChange={async (on) => {
            if (!on) {
              await turnOff();
              return setState("off");
            }
            const r = await turnOn(signedIn);
            setState(r);
            if (r === "denied") {
              Alert.alert("الإشعارات مطفية", "تكدرون تشغلونها من إعدادات الآيفون ← ÉLUE ← الإشعارات.", [
                { text: "رجوع", style: "cancel" },
                { text: "الإعدادات", onPress: () => void Linking.openSettings() },
              ]);
            }
          }}
        />
      </View>
      <T v="small">حالة طلباتكم (تأكد، بالطريق، وصل) وأحياناً عروضنا.</T>
    </Card>
  );
}

function AccountActions() {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);

  function askDelete() {
    Alert.alert("تحذفون حسابكم؟", "تنمسح معلوماتكم وعنوانكم وإشعاراتكم ونقاطكم، وتطلعون من الحساب. طلباتكم السابقة تبقى بسجل الحسابات. ما ينرجع.", [
      { text: "رجوع", style: "cancel" },
      {
        text: "احذفوا حسابي",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            await deleteMyAccount();
            await auth.signOut().catch(() => undefined);
            Alert.alert("انحذف حسابكم", "شكراً لأنكم جرّبتوا ÉLUE.");
          } catch (err) {
            if (err instanceof ApiError && err.code === "team_account") Alert.alert("حساب الفريق", "حسابات فريق ÉLUE تنحذف من لوحة الإدارة.");
            else Alert.alert("ما زبطت", "ما كدرنا نحذف الحساب هسه. تأكدوا من الإنترنت وجرّبوا مرة ثانية.");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  return (
    <Card style={{ gap: space.md }}>
      <T v="title">الحساب</T>
      <Button title="تسجيل الخروج" kind="quiet" onPress={() => void auth.signOut()} disabled={busy} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="حذف الحساب"
        onPress={askDelete}
        disabled={busy}
        style={({ pressed }) => [styles.danger, pressed && { opacity: 0.7 }]}
      >
        <T v="label" style={{ color: colors.error }}>
          {busy ? "لحظة…" : "حذف الحساب"}
        </T>
      </Pressable>
      <T v="caption">يمسح حسابكم ومعلوماتكم من ÉLUE نهائياً.</T>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  danger: { minHeight: 50, borderRadius: 999, borderWidth: 1, borderColor: colors.error, alignItems: "center", justifyContent: "center" },
  status: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: 999 },
});
