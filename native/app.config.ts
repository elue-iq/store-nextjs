// Two apps from one code base, picked by APP_VARIANT (set per build profile in eas.json):
// - production: «ÉLUE» (com.elueiq.app) for the App Store, on the live site's backend.
// - beta (and Expo Go): «ÉLUE Beta» (com.elueiq.app.beta) for TestFlight, on the test site's
//   backend, so trying things never touches real orders.

import type { ConfigContext, ExpoConfig } from "expo/config";

const live = process.env.APP_VARIANT === "production";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  // Plain letters: the native project and target are named from this (É made the Mac and Expo's
  // cloud name them differently). What people see is CFBundleDisplayName below.
  name: live ? "ELUE" : "ELUE Beta",
  ios: {
    ...config.ios,
    infoPlist: { ...config.ios?.infoPlist, CFBundleDisplayName: live ? "ÉLUE" : "ÉLUE Beta" },
    bundleIdentifier: live ? "com.elueiq.app" : "com.elueiq.app.beta",
  },
  android: {
    ...config.android,
    package: live ? "com.elueiq.app" : "com.elueiq.app.beta",
  },
  extra: { ...config.extra, stage: live ? "live" : "test" },
});
