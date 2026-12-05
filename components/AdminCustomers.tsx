"use client";

import { orderTime } from "@/lib/order-time";
import { itemNameAr } from "@/lib/gifts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StatusChip } from "./OrderBits";
import { formatPoints, pointsSummary, type PointsSummary } from "@/lib/loyalty";
import { parseJsonResult } from "@/lib/json-result";
import { baghdadTime, dataClient, type Order } from "@/lib/data";
import { fullAddress } from "@/lib/iraq";
import { getProduct, products } from "@/lib/products";
import { careSummary } from "@/lib/care";
import { EVENT_LABEL, isAutoTag, sortTags, sourceLabel, tagLabel, type EventType } from "@/lib/customers";
import { formatIraqiMobile, toLatinDigits } from "@/lib/phone";
import { formatIQD, payKeyOf } from "@/lib/site";
import { shareAccountUrl } from "@/lib/share";

// A customer is every order with the same WhatsApp number. Built from the
// orders the admin already loads, so there is nothing new to store.
export type Customer = {
  phone: string;
  name: string; // from the latest order
  orders: Order[]; // newest first
  counted: Order[]; // orders that count (not cancelled)
  spent: number;
  delivered: number;
  cancelled: number;
  lastAt: string;
  firstAt: string;
};

export function buildCustomers(orders: Order[]): Customer[] {
  const byPhone = new Map<string, Order[]>();
  for (const o of orders) {
    const list = byPhone.get(o.phone);
    if (list) list.push(o);
    else byPhone.set(o.phone, [o]);
  }
  return [...byPhone.entries()].map(([phone, list]) => {
    const sorted = [...list].sort((a, b) => orderTime(b).localeCompare(orderTime(a)));
    const counted = sorted.filter((o) => o.status !== "CANCELLED");
    return {
      phone,
      name: sorted[0].name,
      orders: sorted,
      counted,
      spent: counted.reduce((n, o) => n + (payKeyOf(o) === "GIFT" ? 0 : o.total), 0),
      delivered: sorted.filter((o) => o.status === "DELIVERED").length,
      cancelled: sorted.length - counted.length,
      lastAt: orderTime(sorted[0]),
      firstAt: orderTime(sorted[sorted.length - 1]),
    };
  });
}

// What the customers function knows about each customer (amplify/functions/customers): tags,
// care answers, activity totals. Customers who signed in but never ordered are only here.
export type CustomerInfo = {
  phone: string;
  name: string | null;
  tags: string[];
  teamTags: string[];
  note: string | null;
  allergies: string[];
  diabetes: boolean;
  careAt: string | null;
  signedIn: boolean;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  signIns: number;
  visits: number;
  views: number;
  carts: number;
  viewed: Record<string, number>;
  firstSource: string | null;
  lastSource: string | null;
  appAt: string | null;
  devices: number;
  lastPushAt: string | null;
  orders: number;
};

let infoCache: { at: number; list: CustomerInfo[] } | null = null;

export function useCustomerInfo(active: boolean) {
  const [list, setList] = useState<CustomerInfo[] | null>(infoCache?.list ?? null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      const { data, errors } = await dataClient.mutations.customerAdmin({ action: "list" });
      if (errors?.length) throw new Error(errors[0].message);
      const r = parseJsonResult<{ customers?: CustomerInfo[] }>(data);
      if (!r?.customers) throw new Error("bad_result");
      infoCache = { at: Date.now(), list: r.customers };
      setList(r.customers);
      setFailed(false);
    } catch (err) {
      console.error("customer info failed", err);
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (active && (!infoCache || Date.now() - infoCache.at > 60_000)) void reload();
  }, [active, reload]);
  const byPhone = useMemo(() => new Map((list ?? []).map((c) => [c.phone, c])), [list]);
  return { list, byPhone, failed, reload };
}

// The orders' customers plus those who only signed in (no order yet).
export function withInfoCustomers(customers: Customer[], info: CustomerInfo[] | null): Customer[] {
  if (!info?.length) return customers;
  const known = new Set(customers.map((c) => c.phone));
  const extra = info
    .filter((i) => !known.has(i.phone) && i.signedIn)
    .map<Customer>((i) => ({
      phone: i.phone,
      name: i.name || formatIraqiMobile(i.phone),
      orders: [],
      counted: [],
      spent: 0,
      delivered: 0,
      cancelled: 0,
      lastAt: i.lastSeenAt ?? i.firstSeenAt ?? "",
      firstAt: i.firstSeenAt ?? i.lastSeenAt ?? "",
    }));
  return [...customers, ...extra];
}

const CARE_TAG = (t: string) => t.startsWith("allergy:") || t === "diabetes";

export function TagChips({ tags, max }: { tags: string[]; max?: number }) {
  const shown = sortTags(tags).slice(0, max ?? tags.length);
  if (!shown.length) return null;
  return (
    <span className="tag-chips">
      {shown.map((t) => (
        <span key={t} className={CARE_TAG(t) ? "tag-chip tag-chip--care" : isAutoTag(t) ? "tag-chip" : "tag-chip tag-chip--team"}>
          {tagLabel(t)}
        </span>
      ))}
    </span>
  );
}

const day = (iso: string) => (iso ? baghdadTime(iso).slice(0, 10) : "—");

type Sort = "recent" | "spent" | "orders";

export function CustomersSummary({ customers }: { customers: Customer[] }) {
  const repeat = customers.filter((c) => c.counted.length >= 2).length;
  const rate = customers.length ? Math.round((repeat / customers.length) * 100) : 0;
  return (
    <dl className="admin-stats">
      <div>
        <dt>العملاء</dt>
        <dd>{customers.length}</dd>
      </div>
      <div>
        <dt>عملاء متكررون</dt>
        <dd>{repeat}</dd>
      </div>
      <div>
        <dt>نسبة التكرار</dt>
        <dd>{rate}%</dd>
      </div>
      <div>
        <dt>إجمالي الإنفاق</dt>
        <dd>{formatIQD(customers.reduce((n, c) => n + c.spent, 0))}</dd>
      </div>
    </dl>
  );
}

export function CustomerList({
  customers,
  info,
  onOpen,
}: {
  customers: Customer[];
  info?: Map<string, CustomerInfo>;
  onOpen: (phone: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [tag, setTag] = useState("");

  // Every tag with how many customers have it (most common first).
  const tagCounts = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of customers) for (const t of info?.get(c.phone)?.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || tagLabel(a[0]).localeCompare(tagLabel(b[0]), "ar"));
  }, [customers, info]);

  const shown = useMemo(() => {
    const q = toLatinDigits(query).trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "").replace(/^0+/, "");
    const list = customers.filter((c) => {
      if (tag && !(info?.get(c.phone)?.tags ?? []).includes(tag)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && c.phone.includes(qDigits)) ||
        c.orders.some((o) => fullAddress(o).toLowerCase().includes(q))
      );
    });
    const by: Record<Sort, (a: Customer, b: Customer) => number> = {
      recent: (a, b) => b.lastAt.localeCompare(a.lastAt),
      spent: (a, b) => b.spent - a.spent,
      orders: (a, b) => b.counted.length - a.counted.length || b.lastAt.localeCompare(a.lastAt),
    };
    return [...list].sort(by[sort]);
  }, [customers, query, sort, tag, info]);

  return (
    <>
      <div className="admin-tools">
        <input
          className="admin-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث بالاسم أو الهاتف أو العنوان"
          aria-label="بحث في العملاء"
        />
        <div className="admin-tools__row">
          <span className="admin-tools__count">{shown.length} عميل</span>
          {tagCounts.length > 0 && (
            <select className="admin-sort" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="التاغ">
              <option value="">كل التاغات</option>
              {tagCounts.map(([t, n]) => (
                <option key={t} value={t}>
                  {tagLabel(t)} ({n})
                </option>
              ))}
            </select>
          )}
          <select className="admin-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="الترتيب">
            <option value="recent">آخر نشاط</option>
            <option value="spent">الأعلى إنفاقًا</option>
            <option value="orders">الأكثر طلبات</option>
          </select>
        </div>
      </div>
      {tag && <PushComposer tags={[tag]} />}
      {shown.length === 0 && <p className="hint">لا يوجد عملاء هنا.</p>}
      <ul className="order-rows">
        {shown.map((c) => {
          const i = info?.get(c.phone);
          const careTags = (i?.tags ?? []).filter((t) => CARE_TAG(t) || !isAutoTag(t));
          return (
            <li key={c.phone}>
              <button type="button" className="order-row" onClick={() => onOpen(c.phone)}>
                <span className="order-row__main">
                  <span className="order-row__top">
                    <strong>{c.name}</strong>
                    {c.counted.length >= 2 && <span className="order-row__paid">متكرر</span>}
                    {!c.orders.length && <span className="order-row__paid order-row__free">بدون طلب</span>}
                  </span>
                  <span className="order-row__name" dir="ltr">
                    {formatIraqiMobile(c.phone)}
                  </span>
                  <span className="order-row__sub">
                    {c.orders.length ? `${c.counted.length} طلب · آخر طلب ${day(c.orders[0] ? orderTime(c.orders[0]) : c.lastAt)}` : `آخر زيارة ${day(c.lastAt)}`}
                  </span>
                  <TagChips tags={careTags} max={4} />
                </span>
                <span className="order-row__side">
                  <strong>{formatIQD(c.spent)}</strong>
                  <span>{c.delivered} مُسلَّم</span>
                </span>
                <svg className="order-row__chevron" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ---- A notification to every customer with a tag -------------------------------------

const LINKS: { url: string; label: string }[] = [
  { url: "/", label: "الصفحة الرئيسية" },
  { url: "/#flavors", label: "النكهات" },
  ...products.map((p) => ({ url: `/products/${p.slug}`, label: p.nameAr })),
  { url: "/app", label: "تنزيل التطبيق" },
  { url: "/account", label: "حسابي" },
];

type Preview = { customers: number; reachable: number; capped: number; willGet: number; devices: number };

function PushComposer({ tags }: { tags: string[] }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [state, setState] = useState<"idle" | "confirm" | "sending" | "sent" | "failed">("idle");
  const [result, setResult] = useState<string>("");
  const key = tags.join("|");

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setState("idle");
    void dataClient.mutations
      .customerAdmin({ action: "pushPreview", tags })
      .then(({ data }) => setPreview(parseJsonResult<Preview>(data)))
      .catch(() => setPreview(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  if (!open) {
    return (
      <button type="button" className="btn btn--quiet btn--small push-composer__open" onClick={() => setOpen(true)}>
        إشعار لهذه المجموعة
      </button>
    );
  }

  async function send() {
    if (state !== "confirm") {
      setState("confirm");
      return;
    }
    setState("sending");
    try {
      const { data, errors } = await dataClient.mutations.customerAdmin({ action: "pushSend", tags, title, body, url });
      if (errors?.length) throw new Error(errors[0].message);
      const r = parseJsonResult<Preview & { sent?: number; failed?: number }>(data);
      setResult(`وصل لـ ${r?.sent ?? 0} جهاز${r?.failed ? ` · فشل ${r.failed}` : ""}${r?.capped ? ` · ${r.capped} وصلهم إشعار اليوم فتركناهم` : ""}`);
      setState("sent");
    } catch (err) {
      console.error("push send failed", err);
      setResult(String((err as Error).message).includes("no_push_key") ? "مفتاح الإشعارات غير مضبوط." : "ما زبط الإرسال.");
      setState("failed");
    }
  }

  const ready = title.trim().length > 1 && body.trim().length > 1 && (preview?.willGet ?? 0) > 0;
  return (
    <section className="order-detail__block push-composer" aria-label="إشعار">
      <h2>إشعار لـ: {tags.map(tagLabel).join(" + ")}</h2>
      <p className="hint">
        {preview
          ? `${preview.customers} عميل · ${preview.reachable} عندهم الإشعارات شغالة · يوصل لـ ${preview.willGet}${preview.capped ? ` (${preview.capped} وصلهم إشعار اليوم)` : ""}`
          : "لحظة…"}
      </p>
      <label className="field">
        <span>العنوان</span>
        <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً: نكهة جديدة 🍫" />
      </label>
      <label className="field">
        <span>النص</span>
        <textarea value={body} maxLength={180} rows={3} onChange={(e) => setBody(e.target.value)} />
      </label>
      <label className="field">
        <span>يفتح على</span>
        <select value={url} onChange={(e) => setUrl(e.target.value)}>
          {LINKS.map((l) => (
            <option key={l.url} value={l.url}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      {(state === "sent" || state === "failed") && <p className={state === "failed" ? "field-note" : "hint"}>{result}</p>}
      <div className="modon__actions">
        {state !== "sent" && (
          <button type="button" className="btn btn--small" disabled={!ready || state === "sending"} onClick={() => void send()}>
            {state === "sending" ? "يرسل…" : state === "confirm" ? `متأكدين؟ إرسال لـ ${preview?.willGet ?? 0}` : `إرسال لـ ${preview?.willGet ?? 0}`}
          </button>
        )}
        <button type="button" className="btn btn--quiet btn--small" onClick={() => setOpen(false)}>
          {state === "sent" ? "تم" : "إلغاء"}
        </button>
      </div>
    </section>
  );
}

export function CustomerDetail({
  customer: c,
  info,
  onInfoChanged,
  onOpenOrder,
  onNewOrder,
}: {
  customer: Customer;
  info?: CustomerInfo;
  onInfoChanged?: () => void;
  onOpenOrder: (orderNumber: string) => void;
  onNewOrder: () => void;
}) {
  const latest = c.orders[0] as Order | undefined;
  // Points from the server (they include points the team gave by hand); the orders' own until then.
  const [serverPoints, setServerPoints] = useState<PointsSummary | null>(null);
  useEffect(() => {
    dataClient.queries
      .myPoints({ phone: c.phone })
      .then(({ data }) => {
        const p = parseJsonResult<PointsSummary>(data);
        if (p && typeof p.balance === "number") setServerPoints(p);
      })
      .catch(() => {});
  }, [c.phone, c.orders.length]);
  const points = serverPoints ?? pointsSummary(c.orders);
  const addresses = useMemo(() => [...new Set(c.orders.map((o) => fullAddress(o)))], [c.orders]);
  const flavors = useMemo(() => {
    const n = new Map<string, number>();
    for (const o of c.counted) for (const i of o.items) if (i) n.set(i.slug, (n.get(i.slug) ?? 0) + i.qty);
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [c.counted]);
  const avg = c.counted.length ? Math.round(c.spent / c.counted.length) : 0;
  const care = info ? careSummary({ allergies: info.allergies, diabetes: info.diabetes }) : "";

  return (
    <div className="customer">
      <section className="order-detail__block">
        <h2>{c.name}</h2>
        <p dir="ltr" className="customer__phone">
          {formatIraqiMobile(c.phone)}
        </p>
        <div className="modon__actions">
          <a className="btn btn--small" href={`https://wa.me/${c.phone}`} target="_blank" rel="noopener noreferrer">
            واتساب
          </a>
          <a className="btn btn--quiet btn--small" href={`tel:+${c.phone}`}>
            اتصال
          </a>
          {latest && (
            <a className="btn btn--quiet btn--small" href={shareAccountUrl(latest)} target="_blank" rel="noopener noreferrer">
              أرسل له رابط حسابه
            </a>
          )}
          <button type="button" className="btn btn--quiet btn--small" onClick={onNewOrder}>
            + طلب جديد له
          </button>
        </div>
      </section>

      {info && (
        <section className={care ? "order-detail__block customer-care customer-care--on" : "order-detail__block customer-care"}>
          <h2>الحساسية والسكري</h2>
          <p>{care ? `⚠️ ${care}` : info.careAt ? "ماكو (جاوب)" : "ما جاوب بعد"}</p>
          {info.careAt && <p className="hint">آخر تحديث {day(info.careAt)}</p>}
        </section>
      )}

      {info && <CustomerTags info={info} onSaved={onInfoChanged} />}

      <section className="order-detail__block">
        <h2>نبذة</h2>
        <dl className="modon__facts">
          <div>
            <dt>أول طلب</dt>
            <dd>{day(c.firstAt)}</dd>
          </div>
          <div>
            <dt>آخر طلب</dt>
            <dd>{day(c.lastAt)}</dd>
          </div>
          {points.pending > 0 && (
            <div>
              <dt>نقاط قيد الانتظار</dt>
              <dd>{formatPoints(points.pending)}</dd>
            </div>
          )}
          {(points.spent > 0 || points.granted !== 0) && (
            <div>
              <dt>نقاط مستخدمة / يدوية</dt>
              <dd>
                {formatPoints(points.spent)} / {points.granted < 0 ? "−" : ""}
                {formatPoints(Math.abs(points.granted))}
              </dd>
            </div>
          )}
          <div>
            <dt>مُسلَّمة</dt>
            <dd>{c.delivered}</dd>
          </div>
          {c.cancelled > 0 && (
            <div>
              <dt>ملغاة</dt>
              <dd>{c.cancelled}</dd>
            </div>
          )}
          {flavors.length > 0 && (
            <div>
              <dt>النكهات</dt>
              <dd>{flavors.map(([slug, n]) => `${getProduct(slug)?.nameAr ?? slug} × ${n}`).join("، ")}</dd>
            </div>
          )}
          <div>
            <dt>{addresses.length > 1 ? "العناوين" : "العنوان"}</dt>
            <dd>{addresses.join(" | ") || (latest ? fullAddress(latest) : "—")}</dd>
          </div>
        </dl>
      </section>

      {info && <CustomerActivity info={info} />}

      <section className="order-detail__block">
        <h2>كل الطلبات ({c.orders.length})</h2>
        <ul className="order-rows">
          {c.orders.map((o) => (
            <li key={o.id}>
              <button type="button" className={`order-row order-row--${o.status.toLowerCase()}`} onClick={() => onOpenOrder(o.orderNumber)}>
                <span className="order-row__main">
                  <span className="order-row__top">
                    <strong dir="ltr">{o.orderNumber}</strong>
                    <StatusChip status={o.status} />
                    {o.paid && <span className="order-row__paid">مدفوع</span>}
                    {o.deliveryPaid ? (
            <span className="order-row__paid">التوصيل مدفوع</span>
          ) : (
            o.freeDelivery && <span className="order-row__paid order-row__free">توصيل مجاني</span>
          )}
                  </span>
                  <span className="order-row__sub">
                    {o.items
                      .filter((i): i is NonNullable<typeof i> => Boolean(i))
                      .map((i) => `${itemNameAr(i)} × ${i.qty}`)
                      .join("، ")}
                  </span>
                </span>
                <span className="order-row__side">
                  <strong>{formatIQD(o.total)}</strong>
                  <span dir="ltr">{day(orderTime(o))}</span>
                </span>
                <svg className="order-row__chevron" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// The tags worked out for this customer, and the team's own tags and note (editable).
function CustomerTags({ info, onSaved }: { info: CustomerInfo; onSaved?: () => void }) {
  const [team, setTeam] = useState<string[]>(info.teamTags);
  const [note, setNote] = useState(info.note ?? "");
  const [draft, setDraft] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  useEffect(() => {
    setTeam(info.teamTags);
    setNote(info.note ?? "");
  }, [info.phone, info.teamTags, info.note]);
  const auto = info.tags.filter((t) => isAutoTag(t));
  const changed = team.join("|") !== info.teamTags.join("|") || note !== (info.note ?? "");

  async function save() {
    setState("saving");
    try {
      const { errors } = await dataClient.mutations.customerAdmin({ action: "setTags", phone: info.phone, tags: team, note });
      if (errors?.length) throw new Error(errors[0].message);
      setState("saved");
      onSaved?.();
    } catch (err) {
      console.error("saving tags failed", err);
      setState("failed");
    }
  }

  function add() {
    const t = draft.replace(/\s+/g, " ").trim().slice(0, 30);
    if (t && !team.includes(t)) setTeam([...team, t]);
    setDraft("");
  }

  return (
    <section className="order-detail__block">
      <h2>التاغات</h2>
      <TagChips tags={auto} />
      <div className="tag-chips tag-chips--team">
        {team.map((t) => (
          <button key={t} type="button" className="tag-chip tag-chip--team" onClick={() => setTeam(team.filter((x) => x !== t))} aria-label={`حذف ${t}`}>
            {t} ✕
          </button>
        ))}
      </div>
      <div className="tag-add">
        <input
          value={draft}
          maxLength={30}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="تاغ جديد (مثلاً: VIP)"
          aria-label="تاغ جديد"
        />
        <button type="button" className="btn btn--quiet btn--small" onClick={add} disabled={!draft.trim()}>
          إضافة
        </button>
      </div>
      <label className="field">
        <span>ملاحظة الفريق</span>
        <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="modon__actions">
        <button type="button" className="btn btn--small" disabled={!changed || state === "saving"} onClick={() => void save()}>
          {state === "saving" ? "يحفظ…" : "حفظ"}
        </button>
        {state === "saved" && !changed && <span className="hint">انحفظ</span>}
        {state === "failed" && <span className="field-note">ما زبط الحفظ</span>}
      </div>
    </section>
  );
}

type ActivityEvent = { type: string; at: string; slug?: string | null; path?: string | null; source?: string | null; value?: number | null; data?: string | null };

// What the customer did on the site: totals, then the latest actions.
function CustomerActivity({ info }: { info: CustomerInfo }) {
  const [events, setEvents] = useState<ActivityEvent[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    setEvents(null);
    void dataClient.mutations
      .customerAdmin({ action: "get", phone: info.phone })
      .then(({ data }) => setEvents(parseJsonResult<{ events?: ActivityEvent[] }>(data)?.events ?? []))
      .catch(() => setEvents([]));
  }, [info.phone]);
  const viewed = Object.entries(info.viewed ?? {}).sort((a, b) => b[1] - a[1]);
  // Page views are many: hidden unless asked for.
  const list = (events ?? []).filter((e) => all || e.type !== "page");

  const what = (e: ActivityEvent) => {
    const label = EVENT_LABEL[e.type as EventType] ?? e.type;
    const name = e.slug ? getProduct(e.slug)?.nameAr ?? e.slug : "";
    const extra =
      e.type === "visit" ? sourceLabel(e.source) : e.type === "order" ? e.data ?? "" : e.type === "page" ? e.path ?? "" : name;
    const qty = (e.type === "add_to_cart" || e.type === "remove_from_cart") && e.value && e.value > 1 ? ` × ${e.value}` : "";
    return [label, extra && `${extra}${qty}`].filter(Boolean).join(": ");
  };

  return (
    <section className="order-detail__block">
      <h2>النشاط على الموقع</h2>
      <dl className="modon__facts">
        <div>
          <dt>أول زيارة</dt>
          <dd>{info.firstSeenAt ? day(info.firstSeenAt) : "—"}</dd>
        </div>
        <div>
          <dt>آخر زيارة</dt>
          <dd>{info.lastSeenAt ? day(info.lastSeenAt) : "—"}</dd>
        </div>
        <div>
          <dt>جاء أول مرة من</dt>
          <dd>{sourceLabel(info.firstSource) || "—"}</dd>
        </div>
        <div>
          <dt>زيارات · تسجيل دخول</dt>
          <dd>
            {info.visits} · {info.signIns}
          </dd>
        </div>
        <div>
          <dt>شاف منتجات · أضاف للسلة</dt>
          <dd>
            {info.views} · {info.carts}
          </dd>
        </div>
        {viewed.length > 0 && (
          <div>
            <dt>أكثر شي شافه</dt>
            <dd>{viewed.slice(0, 3).map(([slug, n]) => `${getProduct(slug)?.nameAr ?? slug} × ${n}`).join("، ")}</dd>
          </div>
        )}
        <div>
          <dt>التطبيق · الإشعارات</dt>
          <dd>
            {info.appAt ? `منزّل (${day(info.appAt)})` : "غير منزّل"} · {info.devices ? `${info.devices} جهاز` : "مطفية"}
          </dd>
        </div>
      </dl>
      {events === null ? (
        <p className="panel-loading">جارٍ تحميل النشاط…</p>
      ) : list.length === 0 ? (
        <p className="hint">ماكو نشاط مسجّل بعد.</p>
      ) : (
        <ol className="activity">
          {list.slice(0, 60).map((e, i) => (
            <li key={`${e.at}-${i}`}>
              <span dir="ltr">{baghdadTime(e.at)}</span>
              <span>{what(e)}</span>
            </li>
          ))}
        </ol>
      )}
      {events && events.some((e) => e.type === "page") && (
        <button type="button" className="link-button" onClick={() => setAll(!all)}>
          {all ? "إخفاء الصفحات" : "إظهار كل الصفحات"}
        </button>
      )}
    </section>
  );
}
