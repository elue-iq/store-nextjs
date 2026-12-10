// Order notifications («تأكّد طلبكم», «طلبكم بالطريق»…) and offers, through Apple (APNs).
// The phone's APNs token is saved on the server as "apns:<token>" (appSubscribe), the same way the
// website's iPhone app does; the server sends with place-order/apns.ts.
// Asked only when the customer chooses (after an order, or «تفعيل الإشعارات» in حسابي), never
// as a condition for anything, and with no reward for saying yes (Apple 4.5.4, 3.2.2).

import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { gql } from "./api";
import { visitorId } from "./visitor";

const OFF = "elue.push.off"; // the customer turned them off in حسابي
const SAVED = "elue.push.saved";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

// The ÉLUE app itself (a real build, also on the simulator). Not Expo Go: there Apple sends to
// Expo's own app, not to ÉLUE.
export const pushSupported = () => Platform.OS === "ios" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

export type PushState = "on" | "off" | "denied" | "unsupported";

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  const { status } = await Notifications.getPermissionsAsync();
  if (status === "denied") return "denied";
  if (status !== "granted") return "off";
  return (await AsyncStorage.getItem(OFF)) === "1" ? "off" : "on";
}

async function save(signedIn: boolean): Promise<boolean> {
  const { data: token } = await Notifications.getDevicePushTokenAsync();
  if (!token || typeof token !== "string") return false;
  const key = `${token}|${signedIn ? "in" : "out"}`;
  await gql(
    `mutation($endpoint:String!,$p256dh:String!,$authKey:String!,$device:String,$installed:Boolean,$visitor:String){appSubscribe(endpoint:$endpoint,p256dh:$p256dh,authKey:$authKey,device:$device,installed:$installed,visitor:$visitor)}`,
    { endpoint: `apns:${token}`, p256dh: "apns", authKey: "apns", device: "iPhone", installed: true, visitor: await visitorId() },
    signedIn ? "user" : "key",
  );
  await AsyncStorage.setItem(SAVED, key);
  return true;
}

// From a tap: asks iOS (the system question appears once), then saves this phone.
export async function turnOn(signedIn: boolean): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  const { status } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
  if (status !== "granted") return status === "denied" ? "denied" : "off";
  await AsyncStorage.removeItem(OFF);
  await save(signedIn).catch((e) => console.warn("push save failed", e));
  return "on";
}

export async function turnOff(): Promise<void> {
  await AsyncStorage.setItem(OFF, "1");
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
