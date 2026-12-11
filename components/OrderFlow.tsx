"use client";

import { pixelInitiateCheckout, pixelPurchase, rememberPendingPurchase } from "@/lib/pixel";
import { HEARD_OPTIONS, readAttribution, trackingNow, type HeardKey } from "@/lib/attribution";
import { ReviewForm } from "./ReviewForm";
import { pendingReview } from "@/lib/reviews";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCart } from "./CartProvider";
import { useToast } from "./Toast";
import { useAuth } from "./AuthProvider";
import { useStock } from "./StockProvider";
import { useCustomer } from "./CustomerProvider";
import { cartConflicts } from "@/lib/care";
import { track } from "@/lib/track";
import { jarsLabel } from "./AddToCart";
import { LoginPanel } from "./LoginPanel";
import { SlotPicker } from "./SlotPicker";
import { CouponBox, PriceLines, useQuote } from "./CouponBox";
import { appDeviceNow } from "@/lib/app-push";
import { RewardPicker } from "./RewardPicker";
import { DEFAULT_SLOT, type SlotKey } from "@/lib/delivery-slot";
import { DeliveryFields, type DeliveryFieldsHandle } from "./DeliveryFields";
import { buildWhatsAppText, priceCart, type CartItem } from "@/lib/order-text";
import { formatIraqiMobile } from "@/lib/phone";
import { formatIQD, freeDeliveryFor, site } from "@/lib/site";
import { QiTransferBox } from "./QiTransfer";
import { FreeDeliveryProgress } from "./CartBar";
import { fullAddress } from "@/lib/iraq";
import { checkDelivery, cleanDelivery, ltr, phone2Error, type DeliveryInfo, type FieldErrors } from "@/lib/validate";
import { dataClient, errorCode, errorDetail, errorFields } from "@/lib/data";
import { OPEN_STATUSES } from "@/lib/order-rules";
import { getProduct, hasKcal, kcalText, kcalUnitEn } from "@/lib/products";
import { GIFT_DROP_TEXT, GIFT_TAG, type GiftDrop } from "@/lib/gifts";
import { EMPTY_DELIVERY, loadProfile, saveProfile, type Profile } from "@/lib/profile";

type Step = "checkout" | "sent" | "failed";

type Placed = DeliveryInfo & {
  orderNumber: string;
  createdAt: string;
  items: CartItem[];
  // Gift jars that went on the order, and (when the gift could not be given) why not.
  gifts: CartItem[];
  giftNote?: GiftDrop | null;
  total: number;
  phone: string;
  note: string;
  // Paying by transfer to ÉLUE's Qi Card account: the amount to transfer (jars + delivery).
  transfer?: number | null;
};

export function OrderFlow() {
  const cart = useCart();
  const toast = useToast();
  const auth = useAuth();
  const stock = useStock();
  // Care answers (allergies, diabetes): products in the cart that don't suit this customer.
  const { care } = useCustomer();
  const careConflicts = cartConflicts(cart.items.map((i) => i.slug), care);
  const checkoutSeen = useRef(false);
  useEffect(() => {
    if (checkoutSeen.current || !cart.ready || !cart.items.length) return;
    checkoutSeen.current = true;
    track("checkout", { value: cart.items.reduce((n, i) => n + i.qty, 0) });
  }, [cart.ready, cart.items]);
  // The jar price with the team's discount; the server prices the order the same way.
  const { lines, total: listTotal } = priceCart(cart.items, undefined, stock.priceOf);
  const jarCount = lines.reduce((n, l) => n + l.qty, 0);
  const signedIn = auth.status === "signedIn";
  // Coupon: the one typed, else the affiliate link's own coupon ("-" = the customer removed it).
  const couponCode = cart.couponCode === "-" ? "" : cart.couponCode || cart.refCoupon?.code || "";
  // A loyalty reward picked by a signed-in customer (it replaces the discount code).
  const rewardId = signedIn && !auth.isAdmin ? cart.rewardId : "";
  // The installed app with notifications on: its notification address (the app gift needs it).
  const [appDevice, setAppDevice] = useState<string | null>(null);
  const [appChecked, setAppChecked] = useState(false);
  useEffect(() => {
    const check = () =>
      void appDeviceNow().then((d) => {
        setAppDevice(d);
        setAppChecked(true);
      });
    check();
    // Back from the phone's settings (notifications turned on or off): check again.
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  const { quote, loading: quoting } = useQuote({
    items: cart.items,
    couponCode: rewardId ? "" : couponCode,
    rewardId,
    refCode: cart.ref,
    signedIn: signedIn && !auth.isAdmin,
    appDevice,
    enabled: cart.ready && auth.status !== "loading" && appChecked,
  });
  // The server's price when we have it (coupon, credit); the list price until then.
  const total = quote?.total ?? listTotal;
  const freeDelivery = quote?.freeDelivery ?? freeDeliveryFor(listTotal);
  const soldOutLines = lines.filter((l) => !stock.isAvailable(l.product.slug));
  // The shop's own (admin) login is for the orders page, not for ordering as a customer.
  const teamDevice = signedIn && auth.isAdmin;

  const [step, setStep] = useState<Step>("checkout");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileState, setProfileState] = useState<"idle" | "loading" | "ready">("idle");
  const [editing, setEditing] = useState(false);
  const [delivery, setDelivery] = useState<DeliveryInfo>(EMPTY_DELIVERY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveToAccount, setSaveToAccount] = useState(true);
  const [note, setNote] = useState("");
  const [phone2, setPhone2] = useState("");
  const [phone2Err, setPhone2Err] = useState("");
  // «How did you hear about us?» (optional).
  const [heard, setHeard] = useState<"" | HeardKey>("");
  const [heardNote, setHeardNote] = useState("");
  const [busy, setBusy] = useState(false);
  // «أوافق أستلم عروض ELUE على واتساب»: optional, off until the customer ticks it.
  const [consent, setConsent] = useState(false);
  // The gift campaign (from the server's quote): one flavor to choose per gift jar.
  const offer = !teamDevice && quote?.gift ? quote.gift : null;
  const giftFlavors = (offer?.products ?? []).filter((slug) => getProduct(slug) && stock.isAvailable(slug));
  const giftOn = Boolean(offer?.eligible) && giftFlavors.length > 0 && lines.length > 0;
  const giftSlots = giftOn ? Math.max(1, offer!.perOrder) : 0;
  const [giftChoice, setGiftChoice] = useState<string[]>([]);
  const [giftErr, setGiftErr] = useState(false);
  const giftPicked = Array.from({ length: giftSlots }, (_, k) => (giftFlavors.includes(giftChoice[k]) ? giftChoice[k] : ""));
  const giftReady = giftPicked.every(Boolean);
  // [{slug, qty}] for the order: the same flavor twice becomes one line of two.
  const giftItems: CartItem[] = [...new Set(giftPicked.filter(Boolean))].map((slug) => ({ slug, qty: giftPicked.filter((s) => s === slug).length }));
  // Pay now on Qi's page (site.qiGateway; always on test branches, in Qi's sandbox), or,
  // while that is off, by transfer to ÉLUE's Qi Card account with the receipt on WhatsApp.
  const onlineOk =
    site.qiGateway ||
    (process.env.NEXT_PUBLIC_STAGE !== "amplify" && site.qiSandboxOnTest) ||
    (signedIn && !auth.isAdmin && site.qiTestPhones.includes(auth.phone));
  const [payOnline, setPayOnline] = useState(false);
  const [payTransfer, setPayTransfer] = useState(false);
  // Inside Baghdad the customer sees the delivery window (6–10 pm, else next day) and must accept it.
  const [slot, setSlot] = useState<SlotKey>(DEFAULT_SLOT);
  const [slotDate, setSlotDate] = useState("");
  const inBaghdad = delivery.province === site.baghdadWindow.province;

  // An order still being handled blocks a new one (the server checks this too).
  // «InitiateCheckout»: once, when the customer reaches the checkout with items.
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !cart.ready || step !== "checkout" || lines.length === 0) return;
    checkoutTracked.current = true;
    pixelInitiateCheckout(cart.items, total);
  }, [cart.ready, cart.items, step, lines.length, total]);

  const [openOrder, setOpenOrder] = useState<string | null>(null);
  // A delivered order waiting for its review: reviewed first, then the customer can order again.
  const [reviewDue, setReviewDue] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [pdfSaved, setPdfSaved] = useState(false);
  const autoSaveStarted = useRef(false);
  const fields = useRef<DeliveryFieldsHandle>(null);

  useEffect(() => {
    if (!signedIn || teamDevice || !auth.owner) {
      setReviewDue(null);
      return setOpenOrder(null);
    }
    let cancelled = false;
    dataClient.models.Order.listOrderByOwner(
      { owner: auth.owner },
      { limit: 200, selectionSet: ["orderNumber", "status", "createdAt", "reviewed"] },
    )
      .then(({ data }) => {
        if (cancelled) return;
        const open = (data ?? [])
          .filter((o) => (OPEN_STATUSES as readonly string[]).includes(o.status))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setOpenOrder(open[0]?.orderNumber ?? null);
        setReviewDue(site.reviewRequiredToReorder ? (pendingReview(data ?? [])?.orderNumber ?? null) : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signedIn, teamDevice, auth.owner, step]);

  // After login: load the saved delivery details once.
  useEffect(() => {
    if (!signedIn || teamDevice) {
      setProfile(null);
      setProfileState("idle");
      return;
    }
    let cancelled = false;
    setProfileState("loading");
    loadProfile()
      .then((p) => {
        if (cancelled) return;
        setProfile(p);
        if (p) setDelivery({ name: p.name, province: p.province, area: p.area, address: p.address });
        setEditing(!p);
      })
      .catch(() => {
        if (!cancelled) setEditing(true);
      })
      .finally(() => {
        if (!cancelled) setProfileState("ready");
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, teamDevice, auth.owner]);

  // ---- Order summary picture ---------------------------------------------
  // Saved by itself right after ordering where a download is quiet (Android,
  // computers); on iPhone it needs a tap (share sheet → «حفظ الصورة»).

  // Read through a ref: a settings refresh must not re-run the automatic save below.
  const priceOfRef = useRef(stock.priceOf);
  priceOfRef.current = stock.priceOf;
  const savePdf = useCallback(
    async (p: Placed, automatic: boolean) => {
      try {
        const { lines: priced } = priceCart(p.items, undefined, priceOfRef.current);
        const { saveOrderImage, isIOS } = await import("@/lib/receipt");
        if (automatic && isIOS()) return;
        const saved = await saveOrderImage(
          {
            ...p,
            items: [
              ...priced.map((l) => ({ slug: l.product.slug, nameAr: l.product.nameAr, nameEn: l.product.nameEn, qty: l.qty, price: l.price })),
              ...priceCart(p.gifts).lines.map((l) => ({ slug: l.product.slug, nameAr: l.product.nameAr, nameEn: l.product.nameEn, qty: l.qty, price: 0, gift: true })),
            ],
          },
          !automatic,
        );
        if (!saved) return;
        setPdfSaved(true);
        if (automatic) toast({ id: "checkout", message: "حفظنا صورة ملخص الطلب على جهازك." });
      } catch {
        if (!automatic) toast({ id: "pdf", tone: "attention", message: "تعذّر تجهيز الصورة الآن. حاول مجددًا." });
      }
    },
    [toast],
  );

  useEffect(() => {
    if (step === "sent" && placed && !autoSaveStarted.current) {
      autoSaveStarted.current = true;
      void savePdf(placed, true);
    }
  }, [step, placed, savePdf]);

  // ---- Actions -----------------------------------------------------------

  function showErrors(found: FieldErrors) {
    setEditing(true);
    setErrors(found);
    setTimeout(() => fields.current?.focusFirstError(found), 0);
    toast({ id: "checkout", tone: "attention", message: "يُرجى مراجعة الحقول المشار إليها." });
  }

  async function placeOrder() {
    if (busy || teamDevice || openOrder) return;
    if (soldOutLines.length) {
      toast({
        id: "checkout",
        tone: "attention",
        message: `نفدت كمية ${soldOutLines.map((l) => l.product.nameAr).join(" و")}. أزلها من السلة لإتمام الطلب.`,
      });
      return;
    }
    const found = checkDelivery(delivery);
    const p2 = phone2Error(phone2);
    setPhone2Err(p2 ?? "");
    if (Object.keys(found).length) return showErrors(found);
    if (p2) return;
    // The gift flavor must be chosen before the order goes.
    if (giftOn && !giftReady) {
      setGiftErr(true);
      document.getElementById("gift-pick")?.scrollIntoView({ block: "center", behavior: "smooth" });
      toast({ id: "checkout", tone: "attention", message: "اختاروا نكهة الهدية قبل تأكيد الطلب." });
      return;
    }
    const gifts = giftOn ? giftItems : [];
    const info = cleanDelivery(delivery);

    setBusy(true);
    // Keep the details for next time (a failure here must not block the order).
    if (editing && saveToAccount) {
      try {
        setProfile(await saveProfile(info, profile?.id));
      } catch (err) {
        console.error("profile save failed", err);
      }
    }

    const snapshot = { ...info, items: cart.items, gifts, total, phone: auth.phone, note: note.trim() };
    try {
      const { data, errors: gqlErrors } = await dataClient.mutations.placeOrder({
        ...info,
        note: snapshot.note || undefined,
        phone2: phone2.trim() || undefined,
        source: cart.source || undefined,
        items: JSON.stringify(cart.items),
        slotAccepted: inBaghdad ? true : undefined,
        deliverySlot: inBaghdad ? slot : undefined,
        deliveryDate: inBaghdad && slotDate ? slotDate : undefined,
        payOnline: onlineOk && payOnline ? true : undefined,
        payTransfer: !onlineOk && payTransfer ? true : undefined,
        couponCode: !rewardId && quote?.coupon?.ok ? quote.coupon.code : undefined,
        rewardId: rewardId && quote?.reward?.ok ? rewardId : undefined,
        ref: cart.ref || undefined,
        attribution: JSON.stringify(readAttribution() ?? {}),
        heardFrom: heard || undefined,
        heardNote: heard === "creator" || heard === "other" ? heardNote.trim().slice(0, 100) || undefined : undefined,
        tracking: JSON.stringify(trackingNow()),
        gifts: gifts.length ? JSON.stringify(gifts) : undefined,
        giftCampaignId: gifts.length ? offer?.id : undefined,
        marketingConsent: consent,
        appDevice: appDevice || undefined,
      });
      // Gift jars are reported to Meta at price 0: they never add to the purchase value.
      const given = data?.giftNote ? [] : gifts;
      const tracked = [...cart.items, ...given.map((g) => ({ ...g, gift: true }))];
      // What the customer is charged: jars (after any discount) + the delivery fee unless it is free.
      const charged = total + (freeDelivery ? 0 : site.deliveryFee);
      if (data?.orderNumber && data.payUrl) {
        rememberPendingPurchase(data.orderNumber, tracked, charged);
        if (data.giftNote) {
          try {
            sessionStorage.setItem("elue-gift-note", JSON.stringify({ orderNumber: data.orderNumber, note: data.giftNote }));
          } catch {}
        }
        track("order", { data: data.orderNumber, value: charged });
        // Paying now: the order is kept until Qi confirms it; the cart is cleared on return.
        window.location.href = data.payUrl;
        return;
      }
      if (data?.orderNumber) {
        setPlaced({
          ...snapshot,
          gifts: given,
          giftNote: (data.giftNote as GiftDrop | null) ?? null,
          orderNumber: data.orderNumber,
          createdAt: data.createdAt,
          transfer: !onlineOk && payTransfer ? charged : null,
        });
        pixelPurchase(tracked, charged, data.orderNumber);
        track("order", { data: data.orderNumber, value: charged });
        setStep("sent");
        cart.clear();
        if (cart.couponCode) cart.setCouponCode("");
        if (cart.rewardId) cart.setRewardId("");
        toast({ id: "checkout", message: `استلمنا طلبك رقم ${ltr(data.orderNumber)}.` });
        window.scrollTo({ top: 0 });
        return;
      }
      const code = errorCode(gqlErrors);
      if (code === "invalid_fields") {
        showErrors(errorFields(gqlErrors) as FieldErrors);
      } else if (code === "out_of_stock") {
        await stock.refresh();
        toast({
          id: "checkout",
          tone: "attention",
          message: "نفدت كمية بعض النكهات في سلتك قبل قليل. أزلها من السلة ثم أكّد الطلب.",
        });
      } else if (code === "review_required") {
        setReviewDue(errorDetail(gqlErrors) || "—");
        window.scrollTo({ top: 0 });
      } else if (code === "open_order") {
        setOpenOrder(errorDetail(gqlErrors) || "—");
        window.scrollTo({ top: 0 });
      } else if (code === "reward") {
        toast({ id: "checkout", tone: "attention", message: `${errorDetail(gqlErrors)} ألغوا المكافأة أو عدّلوا السلة.` });
      } else if (code === "coupon") {
        toast({ id: "checkout", tone: "attention", message: `${errorDetail(gqlErrors)} أزيلوا الكود أو جرّبوا كود ثاني.` });
      } else if (code === "too_many_orders") {
        toast({ id: "checkout", tone: "attention", message: "وصلت إلى الحد اليومي للطلبات. لطلب إضافي راسلنا عبر واتساب." });
      } else if (code === "too_many_jars") {
        toast({
          id: "checkout",
          tone: "attention",
          message: `أقصى عدد في الطلب الواحد ${errorDetail(gqlErrors)} علبة. للطلبات الأكبر راسلنا عبر واتساب.`,
        });
      } else if (code === "busy") {
        toast({ id: "checkout", tone: "attention", message: "طلبك قيد الإرسال الآن. انتظر لحظة قبل المحاولة مجددًا." });
      } else if (code === "pay_failed" || code === "pay_unavailable") {
        toast({ id: "checkout", tone: "attention", message: "تعذّر فتح صفحة الدفع الإلكتروني. اختر الدفع عند الاستلام أو حاول لاحقًا." });
      } else if (code === "empty_cart") {
        toast({ id: "checkout", tone: "attention", message: "السلة فارغة أو فيها خطأ. عُد إلى النكهات وأضفها من جديد." });
      } else if (code === "not_signed_in") {
        // The login on this device is no longer valid: log in again with a fresh code.
        await auth.signOut();
        toast({ id: "checkout", tone: "attention", message: "انتهت جلسة الدخول. سجّل الدخول مجددًا لإتمام الطلب." });
      } else {
        console.error("placeOrder failed", gqlErrors);
        setPlaced({ ...snapshot, orderNumber: "", createdAt: new Date().toISOString() });
        setStep("failed");
      }
    } catch (err) {
      console.error("placeOrder failed", err);
      setPlaced({ ...snapshot, orderNumber: "", createdAt: new Date().toISOString() });
      setStep("failed");
    } finally {
      setBusy(false);
    }
  }

  function changeQty(slug: string, nameAr: string, qty: number) {
    cart.setQty(slug, qty);
    toast({ id: `qty-${slug}`, message: qty < 1 ? `أزلنا ${nameAr} من السلة.` : `${nameAr}: ${jarsLabel(qty)}` });
  }

  // ---- Screens -----------------------------------------------------------

  if (step === "sent" && placed) {
    const followUp = `https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(
      buildWhatsAppText(
        { name: placed.name, phoneDisplay: formatIraqiMobile(placed.phone), address: fullAddress(placed), note: placed.note },
        placed.items,
        placed.orderNumber,
        placed.gifts,
      ),
    )}`;
    return (
      <div className="order-result">
        <h2>استلمنا طلبك</h2>
        <p className="order-result__id">
          رقم الطلب <strong dir="ltr">{placed.orderNumber}</strong>
        </p>
        {placed.transfer ? <QiTransferBox amount={placed.transfer} orderNumber={placed.orderNumber} /> : null}
        {placed.giftNote ? (
          <p className="order-result__gift is-dropped" role="alert">
            {GIFT_DROP_TEXT[placed.giftNote] ?? GIFT_DROP_TEXT.changed}
          </p>
        ) : placed.gifts.length > 0 ? (
          <p className="order-result__gift">
            هديتكم ويّا الطلب:{" "}
            {priceCart(placed.gifts)
              .lines.map((l) => `${l.product.nameAr} × ${l.qty}`)
              .join("، ")}
          </p>
        ) : null}
        <p>
          سيتواصل فريقنا معك عبر واتساب على الرقم <span dir="ltr">{formatIraqiMobile(placed.phone)}</span> لتأكيد موعد
          التوصيل. ويمكنك متابعة حالة الطلب من صفحة «حسابي».
        </p>
        <p className="order-result__muted">
          {pdfSaved
            ? "حفظنا صورة ملخص الطلب على جهازك، ليبقى رقم الطلب وتفاصيله معك."
            : "يمكنك حفظ صورة ملخص الطلب ليبقى رقم الطلب وتفاصيله معك."}
        </p>
        <div className="order-result__actions">
          <Link className="btn btn--full" href="/account">
            تابع طلبك في «حسابي»
          </Link>
          <a className="btn btn--quiet btn--full" href={followUp} target="_blank" rel="noopener noreferrer">
            راسلنا عبر واتساب
          </a>
          <button type="button" className="btn btn--quiet btn--full" onClick={() => void savePdf(placed, false)}>
            حفظ صورة ملخص الطلب
          </button>
          <Link href="/" className="link-button order-result__home">
            العودة إلى الصفحة الرئيسية
          </Link>
        </div>
      </div>
    );
  }

  if (cart.ready && lines.length === 0 && step !== "failed") {
    return (
      <div className="order-empty">
        <p>سلتك فارغة. اختر نكهة للبدء.</p>
        <Link href="/#flavors" className="btn">
          تصفّح النكهات
        </Link>
      </div>
    );
  }

  // A delivered order must be reviewed first (a short, playful form), then ordering opens again.
  if (reviewDue && signedIn && !teamDevice && step === "checkout") {
    return (
      <ReviewForm
        orderNumber={reviewDue}
        intro="قبل ما تطلب مرة ثانية، شاركنا رأيك بطلبك الأخير. دقيقة وحدة، وبعدها سلتك جاهزة."
        onDone={() => {
          setReviewDue(null);
          toast({ id: "checkout", message: "شكراً على تقييمك 🤎 تقدر تكمّل طلبك الآن." });
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  const fallbackHref = placed
    ? `https://wa.me/${site.whatsappNumber}?text=${encodeURIComponent(
        buildWhatsAppText(
          {
            name: placed.name,
            phoneDisplay: placed.phone ? formatIraqiMobile(placed.phone) : "",
            address: fullAddress(placed),
            note: placed.note,
          },
          placed.items,
          undefined,
          placed.gifts,
        ),
      )}`
    : `https://wa.me/${site.whatsappNumber}`;

  return (
    <div className="order-layout">
      <div className="order-summary">
        <h2>طلبك</h2>
        <ul className="order-lines">
          {lines.map((l) => (
            <li key={l.product.slug} style={{ "--band": l.product.band } as React.CSSProperties}>
              <span className="order-lines__swatch" aria-hidden="true" />
              <span className="order-lines__name">
                {l.product.nameAr}
                {hasKcal(l.product) && <small dir="ltr">{kcalText(l.product)} kcal {kcalUnitEn(l.product)}</small>}
                {!stock.isAvailable(l.product.slug) && (
                  <strong className="order-lines__soldout">{stock.isHidden(l.product.slug) ? "غير متوفر حاليًا" : "نفدت الكمية حاليًا"}</strong>
                )}
              </span>
              <span className="stepper stepper--small" role="group" aria-label={`كمية ${l.product.nameAr}`}>
                <button type="button" onClick={() => changeQty(l.product.slug, l.product.nameAr, l.qty - 1)} aria-label="إنقاص الكمية">
                  −
                </button>
                <output>{l.qty}</output>
                <button type="button" onClick={() => changeQty(l.product.slug, l.product.nameAr, l.qty + 1)} aria-label="زيادة الكمية">
                  +
                </button>
              </span>
              <span className="order-lines__price">
                {l.price < l.product.price && <del>{formatIQD(l.product.price * l.qty)}</del>}
                {formatIQD(l.subtotal)}
              </span>
            </li>
          ))}
          {giftItems.map((g) => {
            const p = getProduct(g.slug)!;
            return (
              <li key={`gift-${g.slug}`} className="order-lines__gift" style={{ "--band": p.band } as React.CSSProperties}>
                <span className="order-lines__swatch" aria-hidden="true" />
                <span className="order-lines__name">
                  {p.nameAr}
                  <small>
                    {GIFT_TAG} من ÉLUE × {g.qty}
                  </small>
                </span>
                <span className="gift-tag">{GIFT_TAG}</span>
                <span className="order-lines__price">{formatIQD(0)}</span>
              </li>
            );
          })}
        </ul>
        {giftOn && (
          <section className={`gift-pick${giftErr && !giftReady ? " has-error" : ""}`} id="gift-pick" aria-label="هدية ÉLUE">
            <h3>هديتكم من ÉLUE</h3>
            <p>{giftSlots === 1 ? "اختاروا نكهة العلبة الهدية:" : `اختاروا نكهات ${giftSlots} علب هدية:`}</p>
            {giftPicked.map((picked, k) => (
              <div key={k} className="gift-pick__row" role="radiogroup" aria-label={giftSlots === 1 ? "نكهة الهدية" : `نكهة الهدية ${k + 1}`}>
                {giftSlots > 1 && <span className="gift-pick__n">{k + 1}</span>}
                {giftFlavors.map((slug) => (
                  <button
                    key={slug}
                    type="button"
                    role="radio"
                    aria-checked={picked === slug}
                    className={`gift-pick__chip${picked === slug ? " is-on" : ""}`}
                    onClick={() => {
                      setGiftChoice((c) => Array.from({ length: giftSlots }, (_, i) => (i === k ? slug : (c[i] ?? ""))));
                      setGiftErr(false);
                    }}
                  >
                    {getProduct(slug)!.nameAr}
                  </button>
                ))}
              </div>
            ))}
            {giftErr && !giftReady && <p className="field-error">اختاروا نكهة الهدية قبل تأكيد الطلب.</p>}
          </section>
        )}
        {offer && !offer.eligible && lines.length > 0 && (
          <p className="gift-pick__note">
            {offer.reason === "limit"
              ? "هدية هذا العرض مرة وحدة لكل رقم، وهذا الرقم استلمها من قبل."
              : `الهدية تنضاف مع ${offer.minPaidJars} علب أو أكثر.`}
          </p>
        )}
        <PriceLines quote={quote} />
        <p className="order-total">
          <span>المجموع</span>
          <strong>{formatIQD(total)}</strong>
        </p>
        <RewardPicker quote={quote} selected={rewardId} onPick={(id) => cart.setRewardId(id)} />
        {!rewardId && (
          <CouponBox
            code={couponCode}
            quote={quote}
            loading={quoting}
            onApply={(c) => cart.setCouponCode(c)}
            onRemove={() => cart.setCouponCode("-")}
          />
        )}
        <p className="order-pay">
          تدفعون عند الاستلام <strong>{formatIQD(total + (freeDelivery ? 0 : site.deliveryFee))}</strong>
          {freeDelivery ? " · التوصيل مجاني" : ` · مع التوصيل ${formatIQD(site.deliveryFee)}`}
        </p>
        {!freeDelivery && <FreeDeliveryProgress amount={listTotal} />}
      </div>

      <div className="order-form">
        {step === "failed" ? (
          <div className="order-failed" role="alert">
            <h2>لنُكمل طلبك عبر واتساب</h2>
            <p>حدث خلل أثناء إرسال الطلب. طلبك محفوظ على هذا الجهاز، والرسالة جاهزة: اضغط الزر وأرسلها إلينا مباشرة.</p>
            <a className="btn btn--full" href={fallbackHref} target="_blank" rel="noopener noreferrer">
              أرسل الطلب عبر واتساب
            </a>
            <button
              type="button"
              className="btn btn--quiet btn--full"
              disabled={busy}
              onClick={() => {
                setStep("checkout");
                void placeOrder();
              }}
            >
              {busy ? "جارٍ الإرسال…" : "حاول مجددًا"}
            </button>
          </div>
        ) : auth.status === "loading" ? (
          <p className="panel-loading">لحظة من فضلك…</p>
        ) : auth.status === "signedOut" ? (
          <LoginPanel
            compact
            title="سجّل الدخول لإتمام الطلب"
            intro="نتحقق من رقم الواتساب مرة واحدة فقط، ثم تُحفظ معلومات التوصيل في حسابك وتتابع طلباتك منه."
          />
        ) : teamDevice ? (
          <div className="order-failed" role="note">
            <h2>هذا الجهاز مسجَّل بحساب الفريق</h2>
            <p>
              الحساب الحالي (<span dir="ltr">{formatIraqiMobile(auth.phone)}</span>) مخصص للوحة الطلبات. لإرسال طلب، سجّل
              الخروج ثم ادخل برقم العميل.
            </p>
            <button type="button" className="btn btn--quiet btn--full" onClick={() => void auth.signOut()}>
              تسجيل الخروج
            </button>
          </div>
        ) : profileState !== "ready" ? (
          <p className="panel-loading">نجهّز معلومات التوصيل…</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void placeOrder();
            }}
            noValidate
          >
            <h2>التوصيل</h2>

            <div className="account-phone">
              <span>رقم الواتساب</span>
              <strong dir="ltr">{formatIraqiMobile(auth.phone)}</strong>
              <button type="button" className="link-button" onClick={() => void auth.signOut()}>
                ليس رقمك؟ سجّل الخروج
              </button>
            </div>

            {editing ? (
              <>
                <DeliveryFields
                  ref={fields}
                  idPrefix="checkout"
                  values={delivery}
                  errors={errors}
                  onChange={setDelivery}
                  onErrors={setErrors}
                />
                <label className="check">
                  <input type="checkbox" checked={saveToAccount} onChange={(e) => setSaveToAccount(e.target.checked)} />
                  حفظ هذه المعلومات في حسابي للطلبات القادمة
                </label>
              </>
            ) : (
              <div className="delivery-card">
                <div>
                  <strong>{delivery.name}</strong>
                  <p>{fullAddress(delivery)}</p>
                </div>
                <button type="button" className="link-button" onClick={() => setEditing(true)}>
                  تعديل
                </button>
              </div>
            )}

            <label className={phone2Err ? "has-error" : undefined}>
              <span>
                رقم هاتف ثانٍ <span className="optional">(اختياري)</span>
              </span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="off"
                dir="ltr"
                placeholder="0771 234 5678"
                value={phone2}
                onChange={(e) => {
                  setPhone2(e.target.value);
                  if (phone2Err) setPhone2Err(phone2Error(e.target.value) ?? "");
                }}
                aria-invalid={phone2Err ? true : undefined}
              />
              {phone2Err && <span className="field-error">{phone2Err}</span>}
            </label>

            <label>
              <span>
                ملاحظة <span className="optional">(اختيارية)</span>
              </span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={400} />
            </label>

            <label>
              <span>
                كيف سمعتم عنا؟ <span className="optional">(اختياري)</span>
              </span>
              <select value={heard} onChange={(e) => setHeard(e.target.value as "" | HeardKey)}>
                <option value="">اختاروا</option>
                {HEARD_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            {(heard === "creator" || heard === "other") && (
              <label>
                <span>
                  {heard === "creator" ? "اسم المؤثر" : "تفاصيل"} <span className="optional">(اختياري)</span>
                </span>
                <input value={heardNote} onChange={(e) => setHeardNote(e.target.value)} maxLength={100} />
              </label>
            )}

            {inBaghdad && <SlotPicker id="slot-accept" slot={slot} date={slotDate} onSlot={setSlot} onDate={setSlotDate} />}
            <fieldset className="pay-choice">
              <legend>طريقة الدفع</legend>
              <label className="check">
                <input
                  type="radio"
                  name="pay"
                  checked={!payOnline && !payTransfer}
                  onChange={() => {
                    setPayOnline(false);
                    setPayTransfer(false);
                  }}
                />
                الدفع نقدًا عند الاستلام
              </label>
              {onlineOk ? (
                <label className="check">
                  <input type="radio" name="pay" checked={payOnline} onChange={() => setPayOnline(true)} />
                  الدفع الآن ببطاقة كي (Qi Card)
                </label>
              ) : (
                <label className="check">
                  <input type="radio" name="pay" checked={payTransfer} onChange={() => setPayTransfer(true)} />
                  تحويل على حساب كي (Qi Card)
                </label>
              )}
              {!onlineOk && payTransfer && <QiTransferBox amount={total + (freeDelivery ? 0 : site.deliveryFee)} />}
            </fieldset>
            <label className="check">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              أوافق أستلم عروض ELUE على واتساب
            </label>
            {openOrder && (
              <div className="field-note open-order" role="alert">
                <p>
                  لديك طلب قيد التنفيذ رقم <strong dir="ltr">{openOrder}</strong>. يمكنك طلب جديد بعد توصيله.
                </p>
                <p>
                  لإضافة شيء إليه أو تعديله، راسلنا عبر واتساب.{" "}
                  <a href={`/account?order=${encodeURIComponent(openOrder)}`}>عرض الطلب</a>
                </p>
              </div>
            )}
            {careConflicts.length > 0 && (
              <p className={careConflicts.some((c) => c.strong) ? "care-alert" : "care-alert care-alert--soft"} role="alert">
                ⚠️ {careConflicts.map((c) => `${c.nameAr}: ${c.text}`).join(" · ")}
              </p>
            )}
            {soldOutLines.length > 0 && (
              <p className="field-note" role="alert">
                نفدت كمية {soldOutLines.map((l) => l.product.nameAr).join(" و")} حاليًا. أزلها من السلة لإتمام الطلب.
              </p>
            )}
            <button type="submit" className="btn btn--full" disabled={busy || soldOutLines.length > 0 || Boolean(openOrder)}>
              {busy
                ? "جارٍ إرسال الطلب…"
                : onlineOk && payOnline
                  ? `الدفع الآن · ${formatIQD(total + (freeDelivery ? 0 : site.deliveryFee))}`
                  : !onlineOk && payTransfer
                    ? `تأكيد الطلب · ${formatIQD(total + (freeDelivery ? 0 : site.deliveryFee))}`
                    : `تأكيد الطلب · ${formatIQD(total)}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
