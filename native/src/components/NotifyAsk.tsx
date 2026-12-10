// The first time the app opens: one short question about notifications, then iOS's own question.
// «مو هسه» is always there (Apple 4.5.4: notifications can't be required), and nothing is given
// for saying yes (3.2.2). Asked once; later it can be turned on in حسابي or after an order.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { pushSupported, turnOn } from "@/lib/push";
import { colors, space } from "@/theme";
import { Button, Logo, T } from "./ui";

const ASKED = "elue.push.asked";

export function NotifyAsk() {
  const auth = useAuth();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!pushSupported() || auth.status === "loading") return;
    void (async () => {
      if (await AsyncStorage.getItem(ASKED)) return;
      const { status } = await Notifications.getPermissionsAsync();
      if (status === "undetermined") setTimeout(() => setShow(true), 800);
      else await AsyncStorage.setItem(ASKED, "1");
    })();
  }, [auth.status]);

  async function close(yes: boolean) {
    setShow(false);
    await AsyncStorage.setItem(ASKED, "1");
    if (yes) await turnOn(auth.status === "signedIn").catch(() => undefined);
  }

  return (
    <Modal visible={show} transparent animationType="fade" onRequestClose={() => void close(false)}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Logo width={84} />
          <T v="title" style={{ textAlign: "center", marginTop: space.md }}>
            نبلغكم بحالة طلبكم؟
          </T>
          <T v="small" style={{ textAlign: "center" }}>
            إشعار لمن يتأكد طلبكم، ولمن يطلع بالطريق، ولمن يوصل. وأحياناً عروضنا. تكدرون توقفونها من حسابي بأي وقت.
          </T>
          <Button title="فعّلوا الإشعارات" onPress={() => void close(true)} style={{ alignSelf: "stretch", marginTop: space.lg }} />
          <Button title="مو هسه" kind="quiet" onPress={() => void close(false)} style={{ alignSelf: "stretch" }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(59,42,35,0.35)", justifyContent: "center", padding: space.xl },
  sheet: { backgroundColor: colors.cream, borderRadius: 20, padding: space.xl, alignItems: "center", gap: space.sm, direction: "rtl" },
});
