// Sign-in with the WhatsApp number: the number, then the 4-digit code that arrives on WhatsApp.

import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { normalizeIraqiMobile, formatIraqiMobile } from "@shared/phone";
import { site } from "@shared/site";
import { useAuth } from "@/lib/auth";
import { colors, space } from "@/theme";
import { ErrorText, Field } from "./form";
import { Button, Card, T } from "./ui";

const SEND_ERRORS: Record<string, string> = {
  rate_limited: "طلبتوا رموز كثيرة. انتظروا شوية وجرّبوا مرة ثانية.",
  locked: "انقفل الدخول مؤقتاً بسبب محاولات كثيرة. جرّبوا بعد ساعة.",
  invalid_phone: "الرقم لازم يكون رقم عراقي من 11 خانة يبدأ بـ 07.",
  failed: "ما كدرنا نرسل الرمز هسه. تأكدوا من الإنترنت وجرّبوا مرة ثانية.",
};

export function Login({ title = "تسجيل الدخول", intro }: { title?: string; intro?: string }) {
  const auth = useAuth();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    const normalized = normalizeIraqiMobile(phone);
    if (!normalized) return setError(SEND_ERRORS.invalid_phone);
    setBusy(true);
    setError("");
    const r = await auth.send(normalized);
    setBusy(false);
    if (r === "sent") {
      setStep("code");
      setCode("");
    } else setError(SEND_ERRORS[r] ?? SEND_ERRORS.failed);
  }

  async function confirm(value = code) {
    if (value.length !== 4 || busy) return;
    setBusy(true);
    setError("");
    const r = await auth.confirm(value);
    setBusy(false);
    if (r === "wrong") {
      setCode("");
      setError("الرمز غلط. تأكدوا منه وجرّبوا مرة ثانية.");
    } else if (r === "expired") {
      setStep("phone");
      setError("انتهى الرمز أو استنفدتوا المحاولات. اطلبوا رمز جديد.");
    } else if (r !== "ok") setError("صار خطأ. جرّبوا مرة ثانية.");
  }

  return (
    <Card style={{ gap: space.md }}>
      <T v="title">{title}</T>
      {step === "phone" ? (
        <>
          <T v="small">{intro ?? "برقم الواتساب. يوصلكم رمز من 4 أرقام على واتساب."}</T>
          <Field
            label="رقم الواتساب"
            value={phone}
            onChangeText={(t) => {
              setPhone(t);
              setError("");
            }}
            placeholder="07XX XXX XXXX"
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            ltr
            maxLength={16}
            returnKeyType="send"
            onSubmitEditing={() => void send()}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button title={busy ? "لحظة…" : "أرسلوا الرمز"} onPress={() => void send()} disabled={busy} />
        </>
      ) : (
        <>
          <T v="small">
            أرسلنا الرمز على واتساب إلى {"⁦"}
            {formatIraqiMobile(normalizeIraqiMobile(phone) ?? "")}
            {"⁩"}. {site.codeSenderNote}
          </T>
          <Field
            label="الرمز"
            value={code}
            onChangeText={(t) => {
              const v = t.replace(/[^\d٠-٩]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).slice(0, 4);
              setCode(v);
              setError("");
              if (v.length === 4) void confirm(v);
            }}
            placeholder="– – – –"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            autoFocus
            ltr
            maxLength={4}
            style={{ fontSize: 22, letterSpacing: 8, textAlign: "center" }}
          />
          {error ? <ErrorText>{error}</ErrorText> : null}
          {busy ? (
            <View style={{ alignItems: "center", padding: space.sm }}>
              <ActivityIndicator color={colors.terracotta} />
            </View>
          ) : (
            <Button title="تأكيد" onPress={() => void confirm()} disabled={code.length !== 4} />
          )}
          <Button
            title="تغيير الرقم"
            kind="quiet"
            onPress={() => {
              setStep("phone");
              setError("");
            }}
          />
        </>
      )}
    </Card>
  );
}
