// «طلباتي»: the customer's orders with their status (reloaded whenever the tab is shown, and by
// pulling down). Not signed in: the WhatsApp sign-in.

import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Login } from "@/components/Login";
import { OrderCard } from "@/components/OrderCard";
import { Button, Card, T } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { myOrders, type Order } from "@/lib/orders";
import { colors, space } from "@/theme";

export default function Orders() {
  const auth = useAuth();
  const params = useLocalSearchParams<{ order?: string }>();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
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
        <Login intro="سجّلوا برقم الواتساب حتى تتابعون طلباتكم. يوصلكم رمز من 4 أرقام على واتساب." />
      ) : orders === null && !failed ? (
        <ActivityIndicator color={colors.terracotta} style={{ marginTop: space.xxl }} />
      ) : failed ? (
        <Card>
          <T v="small">ما كدرنا نجيب الطلبات هسه. اسحبوا الصفحة لتحت حتى تتحدّث.</T>
        </Card>
      ) : !orders?.length ? (
        <View style={styles.empty}>
          <T v="title">ما عدكم طلبات بعد</T>
          <Button title="تسوّقوا" onPress={() => router.navigate("/")} style={{ marginTop: space.lg, alignSelf: "stretch" }} />
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          {orders.map((o) => (
            <OrderCard key={o.id} order={o} open={openId === o.orderNumber} onToggle={() => setOpenId(openId === o.orderNumber ? null : o.orderNumber)} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl },
  empty: { alignItems: "center", marginTop: space.xxxl },
});
