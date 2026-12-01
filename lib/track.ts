// Site activity (what visitors look at and do), sent a few actions at a time to the customers
// function, which links it to the customer once they sign in (lib/customers.ts, EVENT_TYPES).
// A visitor is this browser: a random id kept on the device. Nothing here is sent to Meta.
// Best effort: tracking never blocks or breaks the shop.

import { dataClient } from "./data";
import type { EventType } from "./customers";

type Event = { type: EventType; at: number; slug?: string; path?: string; source?: string; value?: number; data?: string };

const VISITOR_KEY = "elue.vid";
const SESSION_KEY = "elue.session";
const QUEUE_KEY = "elue.trackq";
const SESSION_GAP = 30 * 60_000; // a new visit after 30 minutes away

let queue: Event[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let signedIn = false;
let team = false; // the team's own accounts are never tracked
let sending = false;
let started = false;

export function setTrackSignedIn(on: boolean) {
  signedIn = on;
}

export function setTrackTeam(on: boolean) {
  team = on;
  if (on) {
    queue = [];
    persist();
  }
}

export function visitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return "anon-no-storage";
  }
}

function persist() {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-50)));
  } catch {}
}

async function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (sending || !queue.length) return;
  const visitor = visitorId();
  if (visitor === "anon-no-storage") {
    queue = [];
    return;
  }
  const batch = queue.slice(0, 25);
  sending = true;
  try {
    const { errors } = await dataClient.mutations.track(
      { visitor, events: JSON.stringify(batch) },
      { authMode: signedIn ? "userPool" : "apiKey" },
    );
    if (!errors?.length) {
      queue = queue.slice(batch.length);
      persist();
    } else if (errors[0]?.message?.includes("bad_visitor")) {
      queue = [];
      persist();
    }
  } catch {
    // Offline: kept for the next try.
  } finally {
    sending = false;
    if (queue.length) schedule(15_000);
  }
}

function schedule(ms: number) {
  if (timer) return;
  timer = setTimeout(() => void flush(), ms);
}

export function track(type: EventType, props: Omit<Event, "type" | "at"> = {}) {
  if (typeof window === "undefined" || team) return;
  start();
  queue.push({ type, at: Date.now(), ...props });
  persist();
  // Orders and sign-ins go at once; the rest a few seconds later, together.
  schedule(type === "order" || type === "sign_in" || type === "push_open" ? 300 : 5000);
}

// Sends what is waiting now (a page change won't lose it; the tab going away tries once more).
export const flushNow = () => void flush();

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  try {
    const saved = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]") as Event[];
    if (Array.isArray(saved)) queue = [...saved.slice(-50), ...queue];
  } catch {}
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush();
  });
}

// A new visit (session) when the visitor comes back after 30 minutes: records where from.
export function noteVisit(source: string, landing: string) {
  try {
    const last = Number(localStorage.getItem(SESSION_KEY) ?? 0);
    const now = Date.now();
    localStorage.setItem(SESSION_KEY, String(now));
    if (now - last < SESSION_GAP) return;
  } catch {}
  track("visit", { source, path: landing });
}
