// «إتمام الطلب»: sign in, the delivery details (saved for next time), Baghdad's delivery period,
// the server's price, then the order. Payment: cash to the driver on delivery (no in-app payment).

import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { DELIVERY_SLOTS, slotDateOptions, type SlotKey } from "@shared/delivery-slot";
import { PROVINCES } from "@shared/iraq";
import { getProduct } from "@shared/products";
import { formatIQD, freeDeliveryFor, site } from "@shared/site";
import { checkDelivery, cleanDelivery, phone2Error, type FieldErrors } from "@shared/validate";
import { Choice, ErrorText, Field } from "@/components/form";
import { Login } from "@/components/Login";
import { Button, Card, Divider, T, tap } from "@/components/ui";
import { ApiError, fieldsOf } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { getQuote, loadProfile, myOrders, OPEN, placeOrder, saveProfile, type Profile, type Quote } from "@/lib/orders";
import { pushState, turnOn, type PushState } from "@/lib/push";
import { colors, space } from "@/theme";

const ERRORS: Record<string, string> = {
  out_of_stock: "نفدت كمية بعض النكهات قبل شوية. عدّلوا السلة وجرّبوا مرة ثانية.",
  too_many_orders: "وصلتوا للحد اليومي للطلبات. لطلب إضافي راسلونا على واتساب.",
  too_many_jars: "الطلب كبير. للطلبات الكبيرة راسلونا على واتساب.",
  busy: "طلبكم قيد الإرسال. انتظروا لحظة.",
  empty_cart: "السلة فارغة. ارجعوا للنكهات وأضيفوها من جديد.",
  coupon: "الكود ما يشتغل على هذا الطلب.",
};

export default function Checkout() {
  const auth = useAuth();
  const cart = useCart();
  const items = cart.lines.map((l) => ({ slug: l.slug, qty: l.qty }));
  const signedIn = auth.status === "signedIn";

  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [province, setProvince] = useState("");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [phone2, setPhone2] = useState("");
  const [note, setNote] = useState("");
  const [slot, setSlot] = useState<SlotKey>("open");
  const [slotDate, setSlotDate] = useState("");
  const [errors, setErrors] = useState<FieldErrors & { phone2?: string }>({});
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [placed, setPlaced] = useState<string | null>(null);
  const inBaghdad = province === site.baghdadWindow.province;
  const scroll = useRef<ScrollViewInstance>(null);

  // Signed in: the saved details (once), and whether an order is still being handled (each time
  // the screen is shown: the team may have just confirmed, delivered or cancelled it).
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!signedIn || auth.isAdmin) return;
    let live = true;
    setLoading(true);
    loadProfile()
      .catch(() => null)
      .then((p) => {
        if (!live) return;
        setProfile(p);
        if (p) {
          setName(p.name);
          setProvince(p.province);
          setArea(p.area);
          setAddress(p.address);
        }
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [signedIn, auth.isAdmin, auth.owner]);

  const checkOpen = useCallback(() => {
    if (!signedIn || auth.isAdmin) return;
    myOrders(auth.owner)
      .then((orders) => setOpenOrder(orders.find((o) => OPEN.includes(o.status))?.orderNumber ?? null))
      .catch(() => {})
      .finally(() => setChecked(true));
  }, [signedIn, auth.isAdmin, auth.owner]);
  useFocusEffect(checkOpen);

  // The server's price (delivery, the app's free delivery on the first order).
  const key = JSON.stringify([items, signedIn]);
  useEffect(() => {
    if (!items.length || auth.status === "loading") return;
    let live = true;
    const t = setTimeout(() => {
      getQuote(items, signedIn)
        .then((q) => live && setQuote(q))
        .catch(() => live && setQuote(null));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, auth.status]);

  const subtotal = quote?.subtotal ?? cart.total;
  const discount = quote?.discount ?? 0;
  const freeDelivery = quote?.freeDelivery ?? freeDeliveryFor(cart.total);
  const fee = freeDelivery ? 0 : (quote?.deliveryFee ?? site.deliveryFee);
  const toPay = (quote?.total ?? cart.total) + fee;

  async function submit() {
    if (busy) return;
    const info = cleanDelivery({ name, province, area, address });
    const found: FieldErrors & { phone2?: string } = checkDelivery(info);
    const p2 = phone2Error(phone2);
    if (p2) found.phone2 = p2;
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length) {
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setBusy(true);
    try {
      // Kept for next time; a failure here must not block the order.
      const changed = !profile || profile.name !== info.name || profile.province !== info.province || profile.area !== info.area || profile.address !== info.address;
      if (changed) setProfile(await saveProfile(info, profile?.id).catch(() => profile));
      const r = await placeOrder({
        ...info,
        items,
        note: note.trim() || undefined,
        phone2: phone2.trim() || undefined,
        slotAccepted: inBaghdad ? true : undefined,
        deliverySlot: inBaghdad ? slot : undefined,
        deliveryDate: inBaghdad && slotDate ? slotDate : undefined,
      });
      cart.clear();
      setPlaced(r.orderNumber);
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      const code = e?.code ?? "";
      if (code === "invalid_fields") setErrors(fieldsOf(e?.errors) as FieldErrors);
      else if (code === "open_order") setOpenOrder(e?.detail || "—");
      else if (code === "not_signed_in") {
        await auth.signOut();
        setFailure("انتهت جلسة الدخول. سجّلوا الدخول مرة ثانية.");
      } else setFailure(ERRORS[code] ?? "ما وصل الطلب. تأكدوا من الإنترنت وجرّبوا مرة ثانية، أو اطلبوا على واتساب.");
      scroll.current?.scrollToEnd({ animated: true });
    } finally {
      setBusy(false);
    }
  }

  if (placed) return <Placed orderNumber={placed} />;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: "إتمام الطلب" }} />
      <ScrollView ref={scroll} style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentInsetAdjustmentBehavior="automatic">
        {!items.length ? (
          <Card>
            <T v="title">السلة فارغة</T>
            <Button title="شوفوا النكهات" onPress={() => router.navigate("/flavors")} style={{ marginTop: space.lg }} />
          </Card>
        ) : auth.status === "loading" ? (
          <ActivityIndicator color={colors.terracotta} style={{ marginTop: space.xxl }} />
        ) : !signedIn ? (
          <Login title="سجّلوا الدخول لإتمام الطلب" intro="برقم الواتساب، حتى نتواصل وياكم وتتابعون طلبكم. يوصلكم رمز من 4 أرقام على واتساب." />
        ) : auth.isAdmin ? (
          <Card>
            <T v="title">حساب الفريق</T>
            <T v="small" style={{ marginTop: space.xs }}>
              هذا حساب فريق ÉLUE. الطلبات للزبائن تنضاف من لوحة الإدارة.
            </T>
          </Card>
        ) : loading || !checked ? (
          <ActivityIndicator color={colors.terracotta} style={{ marginTop: space.xxl }} />
        ) : openOrder ? (
          <Card style={{ gap: space.sm }}>
            <T v="title">عدكم طلب قيد التجهيز</T>
            <T v="small">
              طلبكم {"⁦"}
              {openOrder}
              {"⁩"} بعده ما وصل. تكدرون تطلبون طلب جديد بعد ما يوصل، وإذا تريدون تضيفون عليه راسلونا على واتساب.
            </T>
            <Button title="شوفوا طلباتي" onPress={() => router.navigate({ pathname: "/account", params: { order: openOrder } })} style={{ marginTop: space.sm }} />
            <Button title="تحديث" kind="quiet" onPress={checkOpen} />
          </Card>
        ) : (
          <View style={{ gap: space.lg }}>
            <T v="h2">معلومات التوصيل</T>
            <Field label="الاسم الكامل" value={name} onChangeText={setName} error={errors.name} placeholder="الاسم واسم الأب أو العائلة" textContentType="name" autoComplete="name" />
            <Choice label="المحافظة" value={province} options={PROVINCES} onChange={setProvince} error={errors.province} placeholder="اختاروا المحافظة" />
            <Field label="المنطقة أو الحي" value={area} onChangeText={setArea} error={errors.area} placeholder="مثلاً: المنصور" />
            <Field label="أقرب نقطة دالة (اختياري)" value={address} onChangeText={setAddress} placeholder="شارع، محلة، أقرب نقطة دالة" multiline style={{ minHeight: 70, paddingTop: space.md, textAlignVertical: "top" }} />
            <Field label="رقم ثاني للتواصل (اختياري)" value={phone2} onChangeText={setPhone2} error={errors.phone2} placeholder="07XX XXX XXXX" keyboardType="phone-pad" ltr maxLength={16} />

            {inBaghdad ? (
              <Card style={{ gap: space.md }}>
                <T v="title">موعد التوصيل في بغداد</T>
                <T v="small">{site.baghdadWindow.note}</T>
                <View style={styles.chips}>
                  {slotDateOptions().map((d) => (
                    <Chip key={d.value || "soon"} label={d.label} on={slotDate === d.value} onPress={() => setSlotDate(d.value)} />
                  ))}
                </View>
                <View style={styles.chips}>
                  {DELIVERY_SLOTS.map((s) => (
                    <Chip key={s.key} label={s.label} on={slot === s.key} onPress={() => setSlot(s.key)} />
                  ))}
                </View>
              </Card>
            ) : null}

            <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="أي شي تحبون نعرفه" multiline maxLength={300} style={{ minHeight: 70, paddingTop: space.md, textAlignVertical: "top" }} />

            <Card>
              {cart.lines.map((l) => {
                const p = getProduct(l.slug);
                return p ? (
                  <View key={l.slug} style={styles.row}>
                    <T v="small" style={{ flex: 1 }}>
                      {p.nameAr} × {l.qty}
                    </T>
                    <T v="small">{formatIQD(p.price * l.qty)}</T>
                  </View>
                ) : null;
              })}
              <Divider />
              {discount > 0 ? <Line label="الخصم" value={`− ${formatIQD(discount)}`} /> : null}
              <Line label="المنتجات" value={formatIQD(quote?.total ?? subtotal - discount)} />
              <Line label="التوصيل" value={freeDelivery ? "مجاني" : formatIQD(fee)} />
              <Divider />
              <Line label="تدفعون للمندوب عند الاستلام" value={formatIQD(toPay)} strong />
              <T v="caption" style={{ marginTop: space.sm }}>
                الدفع نقداً للمندوب عند الاستلام. {site.coldNote.title}.
              </T>
            </Card>

            {failure ? <ErrorText>{failure}</ErrorText> : null}
            <Button title={busy ? "لحظة…" : `تأكيد الطلب · ${formatIQD(toPay)}`} onPress={() => void submit()} disabled={busy} />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[styles.chip, on && styles.chipOn]}
    >
      <T v="small" style={{ color: on ? colors.cream : colors.ink }}>
        {label}
      </T>
    </Pressable>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <T v={strong ? "label" : "small"} style={{ flex: 1 }}>
        {label}
      </T>
      <T v={strong ? "title" : "small"}>{value}</T>
    </View>
  );
}

// After the order: the number, what happens next, and an optional question about notifications.
function Placed({ orderNumber }: { orderNumber: string }) {
  const auth = useAuth();
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => {
    void pushState().then(setPush);
  }, []);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { gap: space.lg }]} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: "استلمنا طلبكم", headerBackVisible: false }} />
      <Card style={{ gap: space.sm, alignItems: "center", paddingVertical: space.xxl }}>
        <T v="h2">شكراً لطلبكم</T>
        <T v="body">
          رقم الطلب {"⁦"}
          {orderNumber}
          {"⁩"}
        </T>
        <T v="small" style={{ textAlign: "center" }}>
          راح نتواصل وياكم على واتساب لتأكيد الطلب. اطلبوا قبل الساعة {site.deliveryCutoff} ويوصلكم غداً.
        </T>
      </Card>
      {push === "off" ? (
        <Card style={{ gap: space.sm }}>
          <T v="title">تريدون نبلغكم بحالة طلبكم؟</T>
          <T v="small">إشعار لمن يتأكد طلبكم ولمن يطلع بالطريق، وأحياناً عروضنا. تكدرون توقفونها من حسابي بأي وقت.</T>
          <Button
            title="فعّلوا الإشعارات"
            onPress={() => void turnOn(auth.status === "signedIn").then(setPush)}
            style={{ marginTop: space.sm }}
          />
        </Card>
      ) : null}
      <Button title="شوفوا طلباتي" kind="quiet" onPress={() => router.navigate({ pathname: "/account", params: { order: orderNumber } })} />
      <Button title="الرئيسية" kind="quiet" onPress={() => router.navigate("/")} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl },
  row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 3 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  chipOn: { backgroundColor: colors.terracotta, borderColor: colors.terracotta },
});
