// This app's own id (like the website's visitor id): the app gift's clock is kept by it on the
// server (AppStart), so reopening the app never restarts it.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";

const KEY = "elue.visitor";
let cached: string | null = null;

export async function visitorId(): Promise<string> {
  if (cached) return cached;
  let v = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!v || !/^[A-Za-z0-9-]{8,64}$/.test(v)) {
    v = Crypto.randomUUID();
    await AsyncStorage.setItem(KEY, v).catch(() => undefined);
  }
  cached = v;
  return v;
}
