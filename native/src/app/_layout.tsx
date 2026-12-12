// The app's frame: ÉLUE's fonts, the cart, right-to-left layout, and the native tab bar
// (a real iPhone / Android tab bar: الرئيسية، النكهات، السلة، حسابي).

import { BodoniModa_400Regular, BodoniModa_400Regular_Italic, BodoniModa_500Medium } from "@expo-google-fonts/bodoni-moda";
import { Cairo_400Regular, Cairo_500Medium, Cairo_600SemiBold, Cairo_700Bold, useFonts } from "@expo-google-fonts/cairo";
import { NativeTabs } from "expo-router/native-tabs";
import * as SplashScreen from "expo-splash-screen";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { NotifyAsk } from "@/components/NotifyAsk";
import { AuthProvider, useAuth } from "@/lib/auth";
import { CartProvider, useCart } from "@/lib/cart";
import { appGiftStatus } from "@/lib/orders";
import { onNotificationTap, refreshIfOn } from "@/lib/push";
import { colors, fonts } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded] = useFonts({
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
    BodoniModa_400Regular,
    BodoniModa_500Medium,
    BodoniModa_400Regular_Italic,
  });

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <AuthProvider>
    <CartProvider>
      <AppEffects />
      <NotifyAsk />
      {/* Right-to-left everywhere (also in Expo Go, which ignores the app's RTL setting). */}
      <View style={{ flex: 1, direction: "rtl", backgroundColor: colors.cream }}>
        <StatusBar style="dark" />
        <Tabs />
      </View>
    </CartProvider>
    </AuthProvider>
  );
}

// On open: start the app gift's clock, keep this phone's notification address current, and
// open the right screen when a notification is tapped.
function AppEffects() {
  const auth = useAuth();
  useEffect(() => {
    void appGiftStatus();
    return onNotificationTap((url) => {
      const order = url.match(/[?&]order=([^&]+)/)?.[1];
      if (order) router.navigate({ pathname: "/account", params: { order: decodeURIComponent(order) } });
      else if (url.startsWith("/account")) router.navigate("/account");
      else router.navigate("/");
    });
  }, []);
  useEffect(() => {
    if (auth.status !== "loading") {
      void refreshIfOn(auth.status === "signedIn");
      void appGiftStatus(); // again after sign-in: the customer's own clock and "already used"
    }
  }, [auth.status]);
  return null;
}

function Tabs() {
  const cart = useCart();
  return (
    <NativeTabs
      tintColor={colors.terracotta}
      iconColor={{ default: colors.muted, selected: colors.terracotta }}
      backgroundColor={colors.cream}
      badgeBackgroundColor={colors.terracotta}
      labelStyle={{ default: { fontFamily: fonts.arMedium, color: colors.muted }, selected: { fontFamily: fonts.arSemi, color: colors.terracotta } }}
    >
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>الرئيسية</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="flavors">
        <NativeTabs.Trigger.Label>النكهات</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "square.grid.2x2", selected: "square.grid.2x2.fill" }} md="grid_view" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="cart">
        <NativeTabs.Trigger.Label>السلة</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "bag", selected: "bag.fill" }} md="shopping_bag" />
        {cart.count > 0 ? <NativeTabs.Trigger.Badge>{String(cart.count)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="account">
        <NativeTabs.Trigger.Label>حسابي</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: "person", selected: "person.fill" }} md="person" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
