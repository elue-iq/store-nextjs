// «حسابي»: like iOS Settings. Signed in: the number, notifications, contact, privacy, sign out
// and delete the account (Apple 5.1.1(v)). Not signed in: the WhatsApp sign-in, then contact.
// The orders have their own tab (طلباتي).

import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Switch, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { formatIraqiMobile } from "@shared/phone";
import { site } from "@shared/site";
import { Login } from "@/components/Login";
import { Group, ListRow, T } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { deleteMyAccount } from "@/lib/orders";
import { pushState, turnOff, turnOn, type PushState } from "@/lib/push";
import { colors, SITE, space } from "@/theme";

export default function Account() {
  const auth = useAuth();
  const signedIn = auth.status === "signedIn";
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      {auth.status === "loading" ? (
        <ActivityIndicator color={colors.terracotta} style={{ marginTop: space.xxl }} />
      ) : !signedIn ? (
        <Login intro="برقم الواتساب، حتى تتابعون طلباتكم. يوصلكم رمز من 4 أرقام على واتساب." />
      ) : (
        <View style={styles.me}>
          <T v="caption">مسجّلين برقم</T>
          <T v="title" en>
            {`\u202A${formatIraqiMobile(auth.phone)}\u202C`}
          </T>
        </View>
      )}

      {signedIn ? <Notifications signedIn /> : null}

      <T v="caption" style={styles.groupLabel}>تواصلوا ويانا</T>
      <Group>
        <ListRow title="واتساب" detail={`\u202A${site.whatsappDisplay}\u202C`} onPress={() => Linking.openURL(`https://wa.me/${site.whatsappNumber}`)} />
        <ListRow title="إنستغرام" detail={site.instagramHandle} onPress={() => Linking.openURL(site.instagramUrl)} />
        <ListRow title="سياسة الخصوصية" last onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)} />
      </Group>

      {signedIn ? (
        <>
          <T v="caption" style={styles.groupLabel}>الحساب</T>
          <AccountActions />
        </>
      ) : null}
    </ScrollView>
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
    <Group>
      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <T v="body">الإشعارات</T>
          <T v="caption">حالة طلباتكم، وأحياناً عروضنا</T>
        </View>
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
    </Group>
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
    <Group>
      <ListRow title="تسجيل الخروج" onPress={() => void auth.signOut()} />
      <ListRow title={busy ? "لحظة…" : "حذف الحساب"} danger last onPress={() => !busy && askDelete()} />
    </Group>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl, gap: space.sm },
  me: { paddingVertical: space.md, paddingHorizontal: space.xs },
  groupLabel: { marginTop: space.lg, paddingHorizontal: space.sm },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
});
