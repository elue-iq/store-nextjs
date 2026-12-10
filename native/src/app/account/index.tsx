// «حسابي»: sign-in, orders and notifications come in the next step of the app.
// For now: how to reach ÉLUE, and the privacy policy.

import * as WebBrowser from "expo-web-browser";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { site } from "@shared/site";
import { Button, Card, T } from "@/components/ui";
import { colors, SITE, space } from "@/theme";

export default function Account() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Card>
        <T v="title">تسجيل الدخول</T>
        <T v="small" style={{ marginTop: space.xs }}>
          برقم الواتساب، حتى تتابعون طلباتكم ونقاطكم. يجهز بالخطوة الجاية من التطبيق.
        </T>
      </Card>

      <View style={{ marginTop: space.xl, gap: space.md }}>
        <Button title={`واتساب ${site.whatsappDisplay}`} kind="quiet" onPress={() => Linking.openURL(`https://wa.me/${site.whatsappNumber}`)} />
        <Button title={`إنستغرام ${site.instagramHandle}`} kind="quiet" onPress={() => Linking.openURL(site.instagramUrl)} />
        <Button title="تقييمات الزبائن" kind="quiet" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/reviews`)} />
        <Button title="الخصوصية" kind="quiet" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream, direction: "rtl" },
  content: { padding: space.lg, paddingBottom: space.xxxl },
});
