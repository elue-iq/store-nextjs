// The native navigation stack inside each tab (title bar, back gesture), in ÉLUE's colours.
// Home also has the brand cards' sheet (info/[id]): a native bottom sheet with a grabber.

import { Stack } from "expo-router";
import { colors, fonts } from "@/theme";

export function TabStack({ title, homeHeader = true, sheets = false }: { title?: string; homeHeader?: boolean; sheets?: boolean }) {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.cream },
        headerShadowVisible: false,
        headerTintColor: colors.terracotta,
        headerTitleStyle: { fontFamily: fonts.arSemi, color: colors.ink },
        // Back is just the arrow (no «رجوع» text).
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: colors.cream },
      }}
    >
      <Stack.Screen name="index" options={{ title, headerShown: homeHeader, headerLargeTitle: false, headerTitleAlign: "center" }} />
      {sheets ? (
        <Stack.Screen
          name="info/[id]"
          options={{ presentation: "formSheet", sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true, sheetCornerRadius: 20, headerShown: false, contentStyle: { backgroundColor: colors.paper } }}
        />
      ) : null}
    </Stack>
  );
}
