// The native navigation stack inside each tab (title bar, back gesture), in ÉLUE's colours.

import { Stack } from "expo-router";
import { colors, fonts } from "@/theme";

export function TabStack({ title, homeHeader = true }: { title?: string; homeHeader?: boolean }) {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.cream },
        headerShadowVisible: false,
        headerTintColor: colors.terracotta,
        headerTitleStyle: { fontFamily: fonts.arSemi, color: colors.ink },
        headerLargeTitleStyle: { fontFamily: fonts.arBold, color: colors.ink },
        headerBackTitle: "رجوع",
        contentStyle: { backgroundColor: colors.cream },
      }}
    >
      <Stack.Screen name="index" options={{ title, headerShown: homeHeader, headerLargeTitle: true }} />
    </Stack>
  );
}
