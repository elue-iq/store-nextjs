// Order notifications («تأكّد طلبكم», «طلبكم بالطريق»…) and offers: on iPhone through Apple (APNs),
// on Android through Google (FCM). The phone's token is saved on the server as "apns:<token>" or
// "fcm:<token>" (appSubscribe); the server sends with place-order/apns.ts and fcm.ts.
// Never required: «بعدين» is always there (Apple 4.5.4). On iPhone nothing is given for saying yes
// (Apple 3.2.2); on Android the app gift needs them on (place-order appGiftProblem).

import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { gql } from "./api";
import { visitorId } from "./visitor";

const OFF = "elue.push.off"; // the customer turned them off in حسابي
// v2: saved again once so Android phones already on get the app gift's notification (19 Dec 2026).
const SAVED = "elue.push.saved.v2";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

// The ÉLUE app itself (a real build, also on the simulator). Not Expo Go: there Apple and Google
// send to Expo's own app, not to ÉLUE.
export const pushSupported = () =>
  (Platform.OS === "ios" || Platform.OS === "android") && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

// Android shows notifications in a channel; created once (the server sends to "default").
let channelReady: Promise<unknown> | null = null;
function androidChannel() {
  if (Platform.OS !== "android") return Promise.resolve();
  channelReady ??= Notifications.setNotificationChannelAsync("default", {
    name: "الطلبات والعروض",
    importance: Notifications.AndroidImportance.HIGH, // the phone's own notification sound
  }).catch(() => undefined);
  return channelReady;
}
const prefix = () => (Platform.OS === "ios" ? "apns" : "fcm");

export type PushState = "on" | "off" | "denied" | "unsupported";

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  // «denied» = the phone won't show its question again: only the phone's settings can turn them on.
  if (status === "denied" && !canAskAgain) return "denied";
  if (status !== "granted") return "off";
  return (await AsyncStorage.getItem(OFF)) === "1" ? "off" : "on";
}

// The state, shared by the screens (strips, pop-up, حسابي); checked again when the app comes back
// (the customer may have turned them on in the phone's settings).
let current: PushState | null = null;
const listeners = new Set<(s: PushState) => void>();
export async function checkPush(): Promise<PushState> {
  const s = await pushState().catch(() => "off" as PushState);
  if (s !== current) {
    current = s;
    listeners.forEach((f) => f(s));
  }
  return s;
}
let watching = false;
export function usePushState(): PushState | null {
  const [s, setS] = useState(current);
  useEffect(() => {
    listeners.add(setS);
    if (!watching) {
      watching = true;
      void checkPush();
      AppState.addEventListener("change", (a) => a === "active" && void checkPush());
    }
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

// The «فعّلوا الإشعارات» button everywhere: the phone's question, or its settings when it won't ask.
export async function askForPush(signedIn: boolean): Promise<PushState> {
  if ((await pushState()) === "denied") {
    await Linking.openSettings().catch(() => {});
    return "denied";
  }
  const s = await turnOn(signedIn);
  await checkPush();
  return s;
}

// This phone's notification address as saved on the server ("fcm:<token>"), while they're on.
export async function savedEndpoint(): Promise<string | null> {
  if ((await pushState()) !== "on") return null;
  const saved = await AsyncStorage.getItem(SAVED);
  const token = saved?.split("|")[0];
  return token ? `${prefix()}:${token}` : null;
}

async function save(signedIn: boolean): Promise<boolean> {
  await androidChannel();
  const { data: token } = await Notifications.getDevicePushTokenAsync();
  if (!token || typeof token !== "string") return false;
  const key = `${token}|${signedIn ? "in" : "out"}`;
  await gql(
    `mutation($endpoint:String!,$p256dh:String!,$authKey:String!,$device:String,$installed:Boolean,$visitor:String){appSubscribe(endpoint:$endpoint,p256dh:$p256dh,authKey:$authKey,device:$device,installed:$installed,visitor:$visitor)}`,
    {
      endpoint: `${prefix()}:${token}`,
      p256dh: prefix(),
      authKey: prefix(),
      device: Platform.OS === "ios" ? "iPhone" : "Android",
      installed: true,
      visitor: await visitorId(),
    },
    signedIn ? "user" : "key",
  );
  await AsyncStorage.setItem(SAVED, key);
  return true;
}

// From a tap: asks iOS (the system question appears once), then saves this phone.
export async function turnOn(signedIn: boolean): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  await androidChannel(); // Android 13+ asks only once a channel exists
  const { status } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
  if (status !== "granted") return status === "denied" ? "denied" : "off";
  await AsyncStorage.removeItem(OFF);
  await save(signedIn).catch((e) => console.warn("push save failed", e));
  await checkPush();
  return "on";
}

export async function turnOff(): Promise<void> {
  await AsyncStorage.setItem(OFF, "1");
  await checkPush();
}

// On open and after sign-in: the token can change (restore, reinstall); save it again when needed.
export async function refreshIfOn(signedIn: boolean): Promise<void> {
  if ((await pushState()) !== "on") return;
  try {
    const { data: token } = await Notifications.getDevicePushTokenAsync();
    if ((await AsyncStorage.getItem(SAVED)) !== `${token}|${signedIn ? "in" : "out"}`) await save(signedIn);
  } catch {}
}

// A tap on a notification: the server puts the page in `url` (/account?order=…, /…).
export function onNotificationTap(open: (url: string) => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    // The server puts `url` at the top of Apple's payload (next to aps).
    const req = r.notification.request;
    const raw = (req.trigger as { payload?: { url?: string } } | null)?.payload?.url;
    const url = String((req.content.data as { url?: string } | undefined)?.url ?? raw ?? "");
    if (url) open(url);
  });
  return () => sub.remove();
}
