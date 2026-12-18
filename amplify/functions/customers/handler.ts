import type { AppSyncIdentityCognito } from "aws-lambda";
import { AdminDeleteUserCommand, AdminGetUserCommand, CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import { getAmplifyDataClientConfig } from "@aws-amplify/backend/function/runtime";
import { env } from "$amplify/env/customers";
import type { Schema } from "../../data/resource";
import { cleanCare } from "../../../lib/care";
import { allTags, cleanTag, EVENT_TYPES, sourceOf, type CustomerFacts, type Touch } from "../../../lib/customers";
import { orderTime } from "../../../lib/order-time";
import { site } from "../../../lib/site";
import { sendPush, type PushTarget } from "../place-order/push";

// Knowing our customers.
//   customerHello  signed in: makes or updates the customer record (one per WhatsApp number),
//                  links this browser's earlier activity to them, returns their care answers.
//   customerCare   their allergies / diabetes (optional; empty clears them).
//   track          site activity, a few actions at a time (signed in or not).
//   customerAdmin  team: customers with tags, one customer's activity, the team's own tags and
//                  note, and a notification to every customer with the chosen tags.
//   deleteMyAccount the customer deletes their account from حسابي (Apple 5.1.1(v), Google Play):
//                  their record, activity, care answers, saved address, phones for notifications,
//                  points given by hand and the login itself. Orders stay (accounting), and so
//                  does the app-gift record (one gift per number).
// The team's own accounts are never tracked or counted as customers.

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>({ authMode: "iam" });
const cognito = new CognitoIdentityProviderClient({});

type CustomerRow = Schema["Customer"]["type"];
type Identity = AppSyncIdentityCognito | null;
const isTeam = (identity: Identity) => (identity?.groups ?? []).includes("ADMINS");
const nowIso = () => new Date().toISOString();
const DAY = 86_400_000;

// ---- Who is calling -------------------------------------------------------------

const phoneCache = new Map<string, string>();
async function callerPhone(identity: Identity): Promise<string | null> {
  if (!identity?.sub || !identity.username) return null;
  const cached = phoneCache.get(identity.sub);
  if (cached) return cached;
  let phone = "";
  const fromToken = String(identity.claims?.phone_number ?? "");
  if (/^\+9647\d{9}$/.test(fromToken)) phone = fromToken.slice(1);
  else {
    try {
      const user = await cognito.send(new AdminGetUserCommand({ UserPoolId: process.env.USER_POOL_ID, Username: identity.username }));
      const p = user.UserAttributes?.find((a) => a.Name === "phone_number")?.Value ?? "";
      if (/^\+9647\d{9}$/.test(p)) phone = p.slice(1);
    } catch (err) {
      console.error("customer lookup failed", (err as Error).message);
    }
  }
  if (!phone) return null;
  phoneCache.set(identity.sub, phone);
  return phone;
}

// JSON values can arrive encoded more than once (the client, then AppSync): unwrap until it
// is no longer a string.
function parseJson<T>(raw: unknown): T | null {
  let v = raw;
  for (let i = 0; i < 3 && typeof v === "string"; i++) {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return v == null || typeof v === "string" ? null : (v as T);
}

const str = (v: unknown, max: number) => {
  const s = String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

function errs(where: string, errors: unknown) {
  if (errors && (errors as unknown[]).length) console.error(where, JSON.stringify(errors).slice(0, 600));
}

async function getCustomer(phone: string): Promise<CustomerRow | null> {
  const { data, errors } = await client.models.Customer.get({ phone });
  errs("reading a customer failed", errors);
  return data ?? null;
}

// ---- Activity -----------------------------------------------------------------

type RawEvent = { type?: string; at?: number; slug?: string; path?: string; source?: string; value?: number; data?: string };
type CleanEvent = { type: string; at: string; slug: string | null; path: string | null; source: string | null; value: number | null; data: string | null };

const TYPES = new Set<string>(EVENT_TYPES);
function cleanEvents(raw: unknown): CleanEvent[] {
  const list = parseJson<RawEvent[]>(raw);
  if (!Array.isArray(list)) return [];
  const now = Date.now();
  return list
    .slice(0, 25)
    .filter((e) => e && TYPES.has(String(e.type)))
    .map((e) => {
      const at = Number(e.at);
      // The phone's clock: kept if it is within the last day (queued offline), otherwise now.
      const when = Number.isFinite(at) && at <= now + 60_000 && at > now - DAY ? at : now;
      const value = Number(e.value);
      return {
        type: String(e.type),
        at: new Date(when).toISOString(),
        slug: str(e.slug, 40),
        path: str(e.path, 200),
        source: str(e.source, 60),
        value: Number.isFinite(value) ? Math.round(value) : null,
        data: str(e.data, 300),
      };
    });
}

type Summary = { visits: number; views: number; carts: number; lastCartAt: string | null; viewed: Record<string, number>; appAt: string | null; lastSource: string | null };

function summarize(events: CleanEvent[]): Summary {
  const s: Summary = { visits: 0, views: 0, carts: 0, lastCartAt: null, viewed: {}, appAt: null, lastSource: null };
  for (const e of events) {
    if (e.type === "visit") {
      s.visits++;
      if (e.source) s.lastSource = e.source;
    }
    if (e.type === "view_product" && e.slug) {
      s.views++;
      s.viewed[e.slug] = (s.viewed[e.slug] ?? 0) + 1;
    }
    if (e.type === "add_to_cart") {
      s.carts++;
      if (!s.lastCartAt || e.at > s.lastCartAt) s.lastCartAt = e.at;
    }
    if (e.type === "app_open" && (!s.appAt || e.at < s.appAt)) s.appAt = e.at;
  }
  return s;
}

// Folds activity into the customer's record (made here if it doesn't exist yet).
async function addToCustomer(phone: string, s: Summary, extra: Partial<CustomerRow> = {}) {
  const c = await getCustomer(phone);
  const viewed = { ...(parseJson<Record<string, number>>(c?.viewed) ?? {}) };
  for (const [k, n] of Object.entries(s.viewed)) viewed[k] = (viewed[k] ?? 0) + n;
  const fields = {
    lastSeenAt: nowIso(),
    visits: (c?.visits ?? 0) + s.visits,
    views: (c?.views ?? 0) + s.views,
    carts: (c?.carts ?? 0) + s.carts,
    viewed: JSON.stringify(viewed),
    ...(s.lastCartAt && (!c?.lastCartAt || s.lastCartAt > c.lastCartAt) ? { lastCartAt: s.lastCartAt } : {}),
    ...(s.appAt && !c?.appAt ? { appAt: s.appAt } : {}),
    ...(s.lastSource ? { lastSource: s.lastSource } : {}),
    ...extra,
  };
  const { errors } = c
    ? await client.models.Customer.update({ phone, ...fields })
    : await client.models.Customer.create({ phone, firstSeenAt: nowIso(), ...fields });
  errs("saving a customer failed", errors);
}

async function saveEvents(visitor: string, phone: string | null, events: CleanEvent[]) {
  const results = await Promise.all(events.map((e) => client.models.CustomerEvent.create({ visitor, ...(phone ? { phone } : {}), ...e })));
  for (const r of results) errs("saving an event failed", r.errors);
}

// A notification opened: count it on its campaign (the link carries ?n=<campaign id>).
async function countOpen(campaignId: string) {
  const { data } = await client.models.PushCampaign.get({ id: campaignId });
  if (data) await client.models.PushCampaign.update({ id: campaignId, opens: (data.opens ?? 0) + 1 });
}

const VISITOR = /^[A-Za-z0-9-]{8,64}$/;

async function track(event: { identity: unknown; arguments: { visitor: string; events: unknown } }) {
  const identity = event.identity as Identity;
  if (isTeam(identity)) return JSON.stringify({ ok: true, skipped: "team" });
  const visitor = String(event.arguments.visitor ?? "");
  if (!VISITOR.test(visitor)) throw new Error("bad_visitor");
  const events = cleanEvents(event.arguments.events);
  if (!events.length) return JSON.stringify({ ok: true, saved: 0 });
  const phone = await callerPhone(identity);
  await saveEvents(visitor, phone, events);
  if (phone) await addToCustomer(phone, summarize(events));
  await Promise.all(
    events
      .filter((e) => e.type === "push_open" && e.data && /^[0-9a-f-]{36}$/.test(e.data))
      .map((e) => countOpen(e.data as string).catch(() => null)),
  );
  return JSON.stringify({ ok: true, saved: events.length });
}

// ---- Hello (sign-in, app open) -----------------------------------------------------

function touchOf(raw: unknown): { last: Touch | null; first: Touch | null } {
  const a = parseJson<Touch & { first?: Touch }>(raw);
  if (!a || typeof a !== "object") return { last: null, first: null };
  return { last: a, first: a.first ?? a };
}

const careOf = (c: CustomerRow | null) => ({
  allergies: cleanCare({ allergies: c?.allergies ?? [] }).allergies,
  diabetes: Boolean(c?.diabetes),
  answeredAt: c?.careAt ?? null,
});

async function customerHello(event: {
  identity: unknown;
  arguments: { visitor?: string | null; attribution?: unknown; installed?: boolean | null; name?: string | null; fresh?: boolean | null };
}) {
  const identity = event.identity as Identity;
  if (!identity?.sub) throw new Error("not_signed_in");
  if (isTeam(identity)) return JSON.stringify({ ok: false, reason: "team" });
  const phone = await callerPhone(identity);
  if (!phone) throw new Error("no_phone");
  const a = event.arguments;
  const touch = touchOf(a.attribution);

  // This browser's activity before they signed in: linked to them now, and counted.
  const visitor = String(a.visitor ?? "");
  let linked: CleanEvent[] = [];
  if (VISITOR.test(visitor)) {
    const { data, errors } = await client.models.CustomerEvent.listCustomerEventByVisitorAndAt({ visitor }, { limit: 500 });
    errs("reading a visitor's activity failed", errors);
    const loose = (data ?? []).filter((e) => e && !e.phone);
    await Promise.all(loose.map((e) => client.models.CustomerEvent.update({ id: e.id, phone })));
    linked = loose.map((e) => ({ type: e.type, at: e.at, slug: e.slug ?? null, path: e.path ?? null, source: e.source ?? null, value: e.value ?? null, data: e.data ?? null }));
  }

  const existing = await getCustomer(phone);
  const extra: Partial<CustomerRow> = { ownerSub: identity.sub };
  if (!existing) {
    extra.firstSource = sourceOf(touch.first);
    extra.signIns = a.fresh ? 1 : 0;
  } else {
    if (!existing.firstSource) extra.firstSource = sourceOf(touch.first);
    if (a.fresh) extra.signIns = (existing.signIns ?? 0) + 1;
  }
  const name = str(a.name, 60);
  if (name && !existing?.name) extra.name = name;
  if (a.installed && !existing?.appAt) extra.appAt = nowIso();
  if (touch.last) extra.lastSource = sourceOf(touch.last);
  await addToCustomer(phone, summarize(linked), extra);
  if (a.fresh && VISITOR.test(visitor)) await saveEvents(visitor, phone, [{ type: "sign_in", at: nowIso(), slug: null, path: null, source: null, value: null, data: null }]);

  return JSON.stringify({ ok: true, care: careOf(await getCustomer(phone)), linked: linked.length });
}

async function customerCare(event: { identity: unknown; arguments: { allergies?: (string | null)[] | null; diabetes?: boolean | null } }) {
  const identity = event.identity as Identity;
  if (!identity?.sub) throw new Error("not_signed_in");
  if (isTeam(identity)) return JSON.stringify({ ok: false, reason: "team" });
  const phone = await callerPhone(identity);
  if (!phone) throw new Error("no_phone");
  const care = cleanCare(event.arguments);
  const fields = { allergies: care.allergies, diabetes: care.diabetes, careAt: nowIso() };
  const existing = await getCustomer(phone);
  const { errors } = existing
    ? await client.models.Customer.update({ phone, ...fields })
    : await client.models.Customer.create({ phone, ownerSub: identity.sub, firstSeenAt: nowIso(), lastSeenAt: nowIso(), ...fields });
  if (errors?.length) {
    errs("saving care answers failed", errors);
    throw new Error("save_failed");
  }
  return JSON.stringify({ ok: true, care: careOf(await getCustomer(phone)) });
}

// ---- The app gift's clock -----------------------------------------------------------
// 48 h (site.appGift.days) from the first time the installed app opened on this phone. Signed
// in: the earliest of the customer's phones (AppGift, per WhatsApp number), so reinstalling or
// a second phone never restarts it. The same rule as place-order's appGiftProblem.

const APP_GIFT_MS = site.appGift.days * DAY;
const appGiftOn = () => process.env.STAGE !== "amplify" || site.appGift.enabled;

async function appGiftStatus(event: { identity: unknown; arguments: { visitor: string } }) {
  const identity = event.identity as Identity;
  if (isTeam(identity) || !appGiftOn()) return JSON.stringify({ on: false });
  const visitor = String(event.arguments.visitor ?? "");
  if (!VISITOR.test(visitor)) throw new Error("bad_visitor");
  const phone = await callerPhone(identity);

  const { data: row } = await client.models.AppStart.get({ visitor });
  let start = row?.startedAt ? Date.parse(row.startedAt) : Date.now();
  if (!row) {
    const { errors } = await client.models.AppStart.create({ visitor, startedAt: new Date(start).toISOString(), ...(phone ? { phone } : {}) });
    errs("saving the app start failed", errors);
  } else if (phone && row.phone !== phone) {
    await client.models.AppStart.update({ visitor, phone });
  }

  let used = false;
  if (phone) {
    const { data: kept } = await client.models.AppGift.get({ phone });
    if (kept?.startedAt) start = Math.min(start, Date.parse(kept.startedAt));
    if (!kept) {
      const { errors } = await client.models.AppGift.create({ phone, startedAt: new Date(start).toISOString() });
      errs("saving the app gift start failed", errors);
    }
    const { data: orders } = await client.models.Order.listOrderByPhone({ phone }, { limit: 200, selectionSet: ["couponCode", "status"] });
    used = (orders ?? []).some((o) => o && o.couponCode === site.appGift.code && o.status !== "CANCELLED");
  }
  const endsAt = start + APP_GIFT_MS;
  return JSON.stringify({ on: true, startedAt: new Date(start).toISOString(), endsAt: new Date(endsAt).toISOString(), used, expired: endsAt <= Date.now() });
}

// ---- Team ---------------------------------------------------------------------

async function listAll<T>(page: (nextToken: string | null) => Promise<{ data: T[] | null; nextToken?: string | null; errors?: unknown }>): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = null;
  do {
    const r = await page(next);
    errs("listing failed", r.errors);
    out.push(...((r.data ?? []).filter(Boolean) as T[]));
    next = r.nextToken ?? null;
  } while (next);
  return out;
}

const subOf = (owner: string | null | undefined) => String(owner ?? "").split("::")[0];

type Row = {
  phone: string;
  name: string | null;
  ownerSub: string | null;
  record: CustomerRow | null;
  orders: { at: string; slugs: { slug: string; qty: number }[]; total: number }[];
  province: string | null;
  devices: PushTarget[];
  tags: string[];
};

// Every customer: those with a record (signed in) and those who only have orders.
async function everyone(): Promise<Row[]> {
  const [records, orders, pushes] = await Promise.all([
    listAll((nextToken) => client.models.Customer.list({ limit: 1000, nextToken })),
    listAll((nextToken) =>
      client.models.Order.list({ limit: 1000, nextToken, selectionSet: ["phone", "name", "status", "createdAt", "orderedAt", "items.*", "province", "owner", "total", "saleType"] }),
    ),
    listAll((nextToken) => client.models.CustomerPush.list({ limit: 1000, nextToken })),
  ]);
  const rows = new Map<string, Row>();
  const row = (phone: string) => {
    let r = rows.get(phone);
    if (!r) {
      r = { phone, name: null, ownerSub: null, record: null, orders: [], province: null, devices: [], tags: [] };
      rows.set(phone, r);
    }
    return r;
  };
  for (const c of records) {
    const r = row(c.phone);
    r.record = c;
    r.name = c.name ?? null;
    r.ownerSub = c.ownerSub ?? null;
  }
  const latest = new Map<string, string>();
  for (const o of orders) {
    if (!o.phone || o.saleType === "WHOLESALE") continue;
    const r = row(o.phone);
    const at = orderTime(o);
    if (!latest.has(o.phone) || at > (latest.get(o.phone) as string)) {
      latest.set(o.phone, at);
      r.name = r.record?.name || o.name || r.name;
      r.province = o.province ?? r.province;
      if (!r.ownerSub && o.owner) r.ownerSub = subOf(o.owner);
    }
    if (o.status === "CANCELLED") continue;
    const slugs = (o.items ?? []).filter((i) => i && !i.gift).map((i) => ({ slug: i!.slug, qty: i!.qty }));
    r.orders.push({ at, slugs, total: o.total });
  }
  const bySub = new Map<string, PushTarget[]>();
  for (const p of pushes) {
    const sub = p.ownerSub || subOf(p.owner);
    if (!sub) continue;
    const list = bySub.get(sub) ?? [];
    list.push({ id: p.id, endpoint: p.endpoint, p256dh: p.p256dh, authKey: p.authKey });
    bySub.set(sub, list);
  }
  const now = Date.now();
  for (const r of rows.values()) {
    r.devices = r.ownerSub ? (bySub.get(r.ownerSub) ?? []) : [];
    const c = r.record;
    const facts: CustomerFacts = {
      allergies: c?.allergies,
      diabetes: c?.diabetes,
      firstSeenAt: c?.firstSeenAt,
      firstSource: c?.firstSource,
      lastCartAt: c?.lastCartAt,
      views: c?.views,
      appAt: c?.appAt,
      province: r.province,
      tags: c?.tags,
      push: r.devices.length > 0,
      orders: r.orders,
    };
    r.tags = allTags(facts, now);
  }
  return [...rows.values()];
}

function brief(r: Row) {
  const c = r.record;
  return {
    phone: r.phone,
    name: r.name,
    tags: r.tags,
    teamTags: (c?.tags ?? []).filter(Boolean),
    note: c?.note ?? null,
    allergies: cleanCare({ allergies: c?.allergies ?? [] }).allergies,
    diabetes: Boolean(c?.diabetes),
    careAt: c?.careAt ?? null,
    signedIn: Boolean(c?.ownerSub),
    firstSeenAt: c?.firstSeenAt ?? null,
    lastSeenAt: c?.lastSeenAt ?? null,
    signIns: c?.signIns ?? 0,
    visits: c?.visits ?? 0,
    views: c?.views ?? 0,
    carts: c?.carts ?? 0,
    viewed: parseJson<Record<string, number>>(c?.viewed) ?? {},
    firstSource: c?.firstSource ?? null,
    lastSource: c?.lastSource ?? null,
    appAt: c?.appAt ?? null,
    devices: r.devices.length,
    lastPushAt: c?.lastPushAt ?? null,
    orders: r.orders.length,
  };
}

const hasAll = (r: Row, tags: string[]) => tags.every((t) => r.tags.includes(t));
const cappedNow = (r: Row, now: number) => Boolean(r.record?.lastPushAt && now - Date.parse(r.record.lastPushAt) < DAY);

async function teamName(identity: Identity): Promise<string> {
  return (await callerPhone(identity)) ?? identity?.username ?? "team";
}

type AdminArgs = { action: string; phone?: string | null; tags?: (string | null)[] | null; note?: string | null; title?: string | null; body?: string | null; url?: string | null };

async function customerAdmin(event: { identity: unknown; arguments: AdminArgs }) {
  const identity = event.identity as Identity;
  if (!isTeam(identity)) throw new Error("not_team");
  const a = event.arguments;
  const tags = [...new Set((a.tags ?? []).map((t) => String(t ?? "").trim()).filter(Boolean))];

  if (a.action === "list") return JSON.stringify({ customers: (await everyone()).map(brief) });

  if (a.action === "get") {
    const phone = String(a.phone ?? "");
    if (!/^9647\d{9}$/.test(phone)) throw new Error("bad_phone");
    const { data, errors } = await client.models.CustomerEvent.listCustomerEventByPhoneAndAt({ phone }, { sortDirection: "DESC", limit: 150 });
    errs("reading activity failed", errors);
    const events = (data ?? []).filter(Boolean).map((e) => ({ type: e.type, at: e.at, slug: e.slug, path: e.path, source: e.source, value: e.value, data: e.data }));
    return JSON.stringify({ events });
  }

  if (a.action === "setTags") {
    const phone = String(a.phone ?? "");
    if (!/^9647\d{9}$/.test(phone)) throw new Error("bad_phone");
    const team = [...new Set(tags.map(cleanTag).filter(Boolean))].slice(0, 20);
    const note = a.note == null ? undefined : (str(a.note, 500) ?? null);
    const existing = await getCustomer(phone);
    const fields = { tags: team, ...(note !== undefined ? { note } : {}) };
    const { errors } = existing ? await client.models.Customer.update({ phone, ...fields }) : await client.models.Customer.create({ phone, ...fields });
    if (errors?.length) {
      errs("saving tags failed", errors);
      throw new Error("save_failed");
    }
    return JSON.stringify({ ok: true, tags: team, note: note ?? existing?.note ?? null });
  }

  if (a.action === "pushPreview" || a.action === "pushSend") {
    if (!tags.length) throw new Error("no_tags");
    const now = Date.now();
    const group = (await everyone()).filter((r) => hasAll(r, tags));
    const reachable = group.filter((r) => r.devices.length);
    const capped = reachable.filter((r) => cappedNow(r, now));
    const targets = reachable.filter((r) => !cappedNow(r, now));
    const preview = {
      customers: group.length,
      reachable: reachable.length,
      capped: capped.length,
      willGet: targets.length,
      devices: targets.reduce((n, r) => n + r.devices.length, 0),
    };
    if (a.action === "pushPreview") return JSON.stringify(preview);

    const title = str(a.title, 60);
    const body = str(a.body, 180);
    const url = str(a.url, 200) ?? "/";
    if (!title || !body) throw new Error("no_text");
    if (!url.startsWith("/") || url.startsWith("//")) throw new Error("bad_url");
    if (!targets.length) return JSON.stringify({ ...preview, sent: 0 });

    const { data: campaign, errors } = await client.models.PushCampaign.create({
      title,
      body,
      url,
      tags,
      createdBy: await teamName(identity),
      customers: group.length,
      phones: preview.devices,
      skipped: capped.length,
      sent: 0,
      failed: 0,
      opens: 0,
    });
    if (!campaign || errors?.length) {
      errs("saving the campaign failed", errors);
      throw new Error("save_failed");
    }
    const link = `${url}${url.includes("?") ? "&" : "?"}n=${campaign.id}`;
    let sent = 0;
    let failed = 0;
    const gone: string[] = [];
    // A few customers at a time, so one slow phone doesn't hold the rest.
    for (let i = 0; i < targets.length; i += 20) {
      const batch = targets.slice(i, i + 20);
      const results = await Promise.all(
        batch.map(async (r) => {
          const res = await sendPush(r.devices, { title, body, url: link, tag: `c-${campaign.id.slice(0, 8)}` });
          if (res.noKey) throw new Error("no_push_key");
          if (res.sent > 0) {
            const { errors } = await client.models.Customer.update({ phone: r.phone, lastPushAt: new Date().toISOString() });
            if (errors?.length) {
              // No record yet (orders only): make it, so the one-a-day rule holds.
              await client.models.Customer.create({ phone: r.phone, lastPushAt: new Date().toISOString() });
            }
          }
          return res;
        }),
      );
      for (const res of results) {
        sent += res.sent;
        failed += res.failed;
        gone.push(...res.gone);
      }
    }
    await Promise.all(gone.map((id) => client.models.CustomerPush.delete({ id }).catch(() => null)));
    await client.models.PushCampaign.update({ id: campaign.id, sent, failed });
    return JSON.stringify({ ...preview, sent, failed, removed: gone.length, campaignId: campaign.id });
  }

  // A notification to every phone with ÉLUE's notifications on (signed in or not), from
  // «العروض والإشعارات». One a day at most per phone, and per customer (with the tag pushes).
  if (a.action === "pushAllPreview" || a.action === "pushAllSend") {
    const now = Date.now();
    const [phones, records] = await Promise.all([
      listAll((nextToken) => client.models.CustomerPush.list({ limit: 1000, nextToken })),
      listAll((nextToken) => client.models.Customer.list({ limit: 1000, nextToken, selectionSet: ["phone", "ownerSub", "lastPushAt"] })),
    ]);
    const customerOf = new Map(records.filter((c) => c.ownerSub).map((c) => [c.ownerSub as string, c]));
    const seen = new Set<string>();
    const devices = phones.filter((p) => p.endpoint && !seen.has(p.endpoint) && seen.add(p.endpoint));
    const recent = (at: string | null | undefined) => Boolean(at && now - Date.parse(at) < DAY);
    const capped = new Set(devices.filter((p) => recent(p.lastPushAt) || recent(customerOf.get(p.ownerSub || subOf(p.owner))?.lastPushAt)));
    const targets = devices.filter((p) => !capped.has(p));
    const preview = { customers: 0, reachable: devices.length, capped: capped.size, willGet: targets.length, devices: targets.length };
    if (a.action === "pushAllPreview") return JSON.stringify(preview);

    const title = str(a.title, 60);
    const body = str(a.body, 180);
    const url = str(a.url, 200) ?? "/";
    if (!title || !body) throw new Error("no_text");
    if (!url.startsWith("/") || url.startsWith("//")) throw new Error("bad_url");
    if (!targets.length) return JSON.stringify({ ...preview, sent: 0 });

    const { data: campaign, errors } = await client.models.PushCampaign.create({
      title,
      body,
      url,
      tags: ["all"],
      createdBy: await teamName(identity),
      customers: devices.length,
      phones: targets.length,
      skipped: capped.size,
      sent: 0,
      failed: 0,
      opens: 0,
    });
    if (!campaign || errors?.length) {
      errs("saving the campaign failed", errors);
      throw new Error("save_failed");
    }
    const link = `${url}${url.includes("?") ? "&" : "?"}n=${campaign.id}`;
    let noKey = 0; // a phone whose service (Apple, Google, web) has no key set: counted, not fatal
    const stamp = new Date().toISOString();
    let sent = 0;
    let failed = 0;
    const gone: string[] = [];
    const reachedSubs = new Set<string>();
    for (let i = 0; i < targets.length; i += 25) {
      const batch = targets.slice(i, i + 25);
      const results = await Promise.all(
        batch.map(async (p) => {
          const res = await sendPush([{ id: p.id, endpoint: p.endpoint, p256dh: p.p256dh, authKey: p.authKey }], {
            title,
            body,
            url: link,
            tag: `c-${campaign.id.slice(0, 8)}`,
          });
          if (res.noKey) noKey++;
          if (res.sent > 0) {
            await client.models.CustomerPush.update({ id: p.id, lastPushAt: stamp });
            const sub = p.ownerSub || subOf(p.owner);
            if (sub) reachedSubs.add(sub);
          }
          return res;
        }),
      );
      for (const res of results) {
        sent += res.sent;
        failed += res.failed;
        gone.push(...res.gone);
      }
    }
    // Customers reached here count for the one-a-day rule of the tag pushes too.
    await Promise.all(
      [...reachedSubs].map((sub) => {
        const c = customerOf.get(sub);
        return c ? client.models.Customer.update({ phone: c.phone, lastPushAt: stamp }).catch(() => null) : null;
      }),
    );
    await Promise.all(gone.map((id) => client.models.CustomerPush.delete({ id }).catch(() => null)));
    await client.models.PushCampaign.update({ id: campaign.id, sent, failed: failed + noKey });
    if (!sent && noKey) throw new Error("no_push_key");
    return JSON.stringify({ ...preview, sent, failed: failed + noKey, removed: gone.length, campaignId: campaign.id });
  }

  if (a.action === "campaigns") {
    const list = await listAll((nextToken) => client.models.PushCampaign.list({ limit: 200, nextToken }));
    list.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    return JSON.stringify({ campaigns: list.slice(0, 50) });
  }

  throw new Error("unknown_action");
}

// ---- Deleting an account ----------------------------------------------------------

async function deleteMyAccount(event: { identity: unknown }) {
  const identity = event.identity as Identity;
  if (!identity?.sub || !identity.username) throw new Error("not_signed_in");
  if (isTeam(identity)) throw new Error("team_account"); // the team's logins are managed on /admin
  const phone = await callerPhone(identity);
  const sub = identity.sub;
  const done: Record<string, number> = {};
  const del = async <T,>(what: string, rows: T[], remove: (r: T) => Promise<{ errors?: unknown }>) => {
    let n = 0;
    for (const r of rows) {
      const res = await remove(r);
      if (res.errors) console.error(`deleteMyAccount: ${what} not deleted`, JSON.stringify(res.errors).slice(0, 300));
      else n++;
    }
    done[what] = n;
  };

  // Phones that get notifications (by the plain sub field, and by owner for older rows).
  const pushes = new Map<string, { id: string }>();
  for (const r of await listAll((nextToken) => client.models.CustomerPush.listCustomerPushByOwnerSub({ ownerSub: sub }, { limit: 100, nextToken }))) pushes.set(r.id, r);
  for (const r of await listAll((nextToken) => client.models.CustomerPush.listCustomerPushByOwner({ owner: `${sub}::${identity.username}` }, { limit: 100, nextToken }))) pushes.set(r.id, r);
  await del("pushes", [...pushes.values()], (r) => client.models.CustomerPush.delete({ id: r.id }));

  // Saved delivery details (no index: one small row per customer).
  const profiles = await listAll((nextToken) => client.models.CustomerProfile.list({ filter: { owner: { contains: sub } }, limit: 1000, nextToken }));
  await del("profiles", profiles.filter((r) => subOf(r.owner) === sub), (r) => client.models.CustomerProfile.delete({ id: r.id }));

  if (phone) {
    const events = await listAll((nextToken) => client.models.CustomerEvent.listCustomerEventByPhoneAndAt({ phone }, { limit: 500, nextToken }));
    await del("events", events, (r) => client.models.CustomerEvent.delete({ id: r.id }));
    const grants = await listAll((nextToken) => client.models.PointsGrant.listPointsGrantByPhone({ phone }, { limit: 500, nextToken }));
    await del("points", grants, (r) => client.models.PointsGrant.delete({ id: r.id }));
    const rec = await getCustomer(phone);
    if (rec) await del("customer", [rec], () => client.models.Customer.delete({ phone }));
    phoneCache.delete(sub);
  }

  // Last: the login itself (signs them out everywhere).
  await cognito.send(new AdminDeleteUserCommand({ UserPoolId: process.env.USER_POOL_ID, Username: identity.username }));
  console.log("deleteMyAccount", phone ? `…${phone.slice(-4)}` : "no phone", JSON.stringify(done));
  return JSON.stringify({ ok: true });
}

// ---- Entry ----------------------------------------------------------------------

// An order's status changed (DynamoDB stream of the Order table, amplify/backend.ts): the customer's
// phones hear about it. Team-entered orders and test orders of the App Store review are skipped.
type StreamImage = Record<string, { S?: string; NULL?: boolean } | undefined>;
type StreamRecord = { eventName?: string; dynamodb?: { NewImage?: StreamImage; OldImage?: StreamImage } };

const STATUS_PUSH: Partial<Record<string, { title: string; body: (n: string) => string }>> = {
  CONFIRMED: { title: "تأكّد طلبكم", body: (n) => `رقم الطلب ${n}. نجهزه هسه.` },
  OUT_FOR_DELIVERY: { title: "طلبكم بالطريق", body: (n) => `رقم الطلب ${n}. المندوب جاي لكم.` },
  DELIVERED: { title: "وصل طلبكم", body: () => "بالعافية. خلّوه بالبراد." },
  CANCELLED: { title: "انلغى طلبكم", body: (n) => `رقم الطلب ${n}. للاستفسار راسلونا على واتساب.` },
};

async function orderStatusPushes(records: StreamRecord[]) {
  for (const rec of records) {
    try {
      const now = rec.dynamodb?.NewImage;
      const before = rec.dynamodb?.OldImage;
      const status = now?.status?.S;
      if (rec.eventName !== "MODIFY" || !status || status === before?.status?.S) continue;
      const push = STATUS_PUSH[status];
      const owner = now?.owner?.S;
      const orderNumber = now?.orderNumber?.S ?? "";
      if (!push || !owner || now?.createdBy?.S) continue;
      const sub = owner.split("::")[0];
      const rows = new Map<string, Schema["CustomerPush"]["type"]>();
      for (const r of await listAll((nextToken) => client.models.CustomerPush.listCustomerPushByOwnerSub({ ownerSub: sub }, { limit: 100, nextToken }))) rows.set(r.id, r);
      for (const r of await listAll((nextToken) => client.models.CustomerPush.listCustomerPushByOwner({ owner }, { limit: 100, nextToken }))) rows.set(r.id, r);
      const targets = [...rows.values()].map((r) => ({ id: r.id, endpoint: r.endpoint, p256dh: r.p256dh, authKey: r.authKey }));
      if (!targets.length) continue;
      const res = await sendPush(targets, {
        title: push.title,
        body: push.body(orderNumber),
        url: `/account?order=${encodeURIComponent(orderNumber)}`,
        tag: `order-${orderNumber}`,
      });
      console.log("order status push", orderNumber, status, JSON.stringify({ phones: targets.length, sent: res.sent, failed: res.failed, gone: res.gone.length }));
      await Promise.all(res.gone.map((id) => client.models.CustomerPush.delete({ id }).catch(() => null)));
    } catch (err) {
      console.error("order status push failed", (err as Error).message);
    }
  }
}

export const handler = async (event: unknown) => {
  const records = (event as { Records?: StreamRecord[] } | null)?.Records;
  if (Array.isArray(records)) return orderStatusPushes(records);
  const ev = event as { fieldName?: string; info?: { fieldName?: string } } | null;
  const field = ev?.fieldName ?? ev?.info?.fieldName;
  if (field === "track") return track(event as Parameters<typeof track>[0]);
  if (field === "customerHello") return customerHello(event as Parameters<typeof customerHello>[0]);
  if (field === "customerCare") return customerCare(event as Parameters<typeof customerCare>[0]);
  if (field === "customerAdmin") return customerAdmin(event as Parameters<typeof customerAdmin>[0]);
  if (field === "appGiftStatus") return appGiftStatus(event as Parameters<typeof appGiftStatus>[0]);
  if (field === "deleteMyAccount") return deleteMyAccount(event as Parameters<typeof deleteMyAccount>[0]);
  throw new Error("unknown_field");
};
