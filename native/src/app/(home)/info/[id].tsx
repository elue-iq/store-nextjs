// A brand card's full text, as a sheet over Home.

import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet } from "react-native";
import { T } from "@/components/ui";
import { INFO } from "@/lib/info";
import { colors, space } from "@/theme";

export default function InfoSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const info = INFO.find((i) => i.id === id);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <T v="h2">{info?.title ?? ""}</T>
      {info?.body.map((line) => (
        <T key={line} v="body" style={{ marginTop: space.sm }}>
          {line}
        </T>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper, direction: "rtl" },
  content: { padding: space.xl, paddingTop: space.xxl },
});
