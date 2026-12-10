// Which backend the app talks to. The App Store app (bundle com.elueiq.app) uses the live site's
// backend; «ÉLUE Beta» (TestFlight) and Expo Go use the test site's. Set in app.config.ts
// (extra.stage) from the build profile. These values are public: the website ships them too.

import * as Application from "expo-application";
import Constants from "expo-constants";

type Backend = { stage: "live" | "test"; graphql: string; apiKey: string; userPoolId: string; clientId: string; region: string };

const BACKENDS: Record<"live" | "test", Backend> = {
  live: {
    stage: "live",
    graphql: "https://cuwdsgtqznd43alzsn6usuijje.appsync-api.eu-central-1.amazonaws.com/graphql",
    apiKey: "da2-aofyp3cm3neqlonywfeh4gubxa",
    userPoolId: "eu-central-1_CjGHe9u8e",
    clientId: "7r0e4ttck67qdhhnej7tm6lddd",
    region: "eu-central-1",
  },
  test: {
    stage: "test",
    graphql: "https://wfbh7xvd4jgpva3wy7qyxucxby.appsync-api.eu-central-1.amazonaws.com/graphql",
    apiKey: "da2-bbfa3vfygvhjjdxmt6yd2bxrtu",
    userPoolId: "eu-central-1_bkVNvWFjN",
    clientId: "2c8mrnhl81hbgp5p403nfn486e",
    region: "eu-central-1",
  },
};

// The App Store app's own bundle id decides it (safe however the app was built: Xcode or EAS);
// the build setting is only a fallback (web preview).
const bundle = Application.applicationId;
const stage =
  bundle === "com.elueiq.app" ? "live" : bundle ? "test" : (Constants.expoConfig?.extra as { stage?: string } | undefined)?.stage === "live" ? "live" : "test";
export const backend = BACKENDS[stage];
export const isTestBackend = backend.stage === "test";
