// One order: number, status pill, date; tap to open the items, delivery and total.

import { Linking, Pressable, StyleSheet, View } from "react-native";
import { slotText } from "@shared/delivery-slot";
import { formatIQD, site } from "@shared/site";
import { Button, Card, Divider, T, tap } from "@/components/ui";
import { OPEN, STATUS_AR, type Order } from "@/lib/orders";
import { colors, space } from "@/theme";

export function OrderCard({ order: o, open, onToggle }: { order: Order; open: boolean; onToggle: () => void }) {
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


const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  status: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: 999 },
});
