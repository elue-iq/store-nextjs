import { a, defineData, type ClientSchema } from "@aws-amplify/backend";
import { placeOrder } from "../functions/place-order/resource";
import { modon } from "../functions/modon/resource";
import { boxy } from "../functions/boxy/resource";
import { eatix } from "../functions/eatix/resource";
import { dispatch } from "../functions/dispatch/resource";
import { submitReview } from "../functions/submit-review/resource";
import { courierApp } from "../functions/courier-app/resource";
import { customers } from "../functions/customers/resource";

// Orders live in DynamoDB (one table, managed by Amplify).
//
// Who can do what:
//   - A customer can only READ their own orders (the "owner" field), and
//     read/edit their own CustomerProfile.
//   - The ADMINS group (ÉLUE team) can read and update every order. Customers
//     can never change an order: changes go through the team.
//   - Nobody creates orders directly: the placeOrder function checks the
//     cart, prices it from our own product list, saves it, then tells Telegram.
//     The team can also place an order for a customer (placeOrder with customerPhone).
//   - Team-only fields (cashier number, who created/edited) are hidden from customers.

const schema = a
  .schema({
    OrderStatus: a.enum(["NEW", "CONFIRMED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]),

    OrderItem: a.customType({
      slug: a.string().required(),
      nameAr: a.string().required(),
      nameEn: a.string().required(),
      qty: a.integer().required(),
      price: a.integer().required(),
      // A gift jar (see lib/gifts.ts): price 0, and the gift campaign's id or "manual".
      gift: a.boolean(),
      campaignId: a.string(),
    }),

    Order: a
      .model({
        orderNumber: a.string().required(),
        phone: a.string().required(),
        name: a.string().required(),
        province: a.string(),
        area: a.string(),
        address: a.string().required(),
        note: a.string(),
        phone2: a.string(), // optional second phone number (9647XXXXXXXXX)
        source: a.string(),
        items: a.ref("OrderItem").required().array().required(),
        jars: a.integer().required(), // PAID jars only; gift jars are in giftUnits
        // "WHOLESALE": a B2B order at a team-set jar price (lib/wholesale.ts); empty = retail.
        saleType: a.string(),
        businessName: a.string(), // the business a wholesale order is for (shown on its invoice)
        total: a.integer().required(),
        // Gift jars on the order (lines with gift = true) and the gift campaign they belong
        // to ("manual" = added by hand by the team). See lib/gifts.ts.
        giftUnits: a.integer(),
        giftCampaignId: a.string(),
        // The customer ticked «أوافق أستلم عروض ELUE على واتساب» at checkout.
        marketingConsent: a.boolean(),
        // The customer's care answers when they ordered (lib/care.ts): «حليب، مكسرات · سكري»,
        // and the products in the order that don't suit them. Shown to the team on the order.
        care: a.string(),
        careAlert: a.string(),
        status: a.ref("OrderStatus").required(),
        telegramSent: a.boolean(),
        // Number of the same order in the cashier system, typed in by the team.
        cashierOrderId: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // Team member's WhatsApp number when the team placed the order for the customer.
        createdBy: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // Last team member who changed the order (details or status), and when.
        editedBy: a.string().authorization((allow) => [allow.group("ADMINS")]),
        editedAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        // The team can record an order under another day (ISO, same clock time): see lib/order-time.ts.
        orderedAt: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // Customer already paid for the jars (e.g. Qi transfer); the driver
        // then collects only the delivery fee. `paid` is readable by the customer
        // (so their order shows it); the note is team only.
        paid: a.boolean(), // inherits model auth: owner read, team read/write
        paidNote: a.string().authorization((allow) => [allow.group("ADMINS")]), // how it was paid (e.g. Qi)
        // How the customer paid in advance (jars and/or delivery fee): QI | ZAINCASH | OTHER,
        // or GIFT when ÉLUE gave the jars free. payRef = the transaction / transfer
        // number (required for QI, ZAINCASH and OTHER). Team only; no method = cash to the driver.
        payMethod: a.string().authorization((allow) => [allow.group("ADMINS")]),
        payRef: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // ÉLUE covers the delivery fee (free delivery as a gift / offer); the driver
        // then collects only the jars. Readable by the customer so their order shows it.
        freeDelivery: a.boolean(),
        // The customer already paid the delivery fee (card, transfer…); the driver
        // then collects only the jars. Not a cost to ÉLUE (unlike freeDelivery).
        deliveryPaid: a.boolean(),
        // Delivery tracking for the customer (from the courier's status updates,
        // in our own wording): current line, expected arrival, and the steps so far.
        // Written only by the modon function; the customer can read them.
        trackStatus: a.string(),
        trackEta: a.datetime(),
        trackEvents: a.json(),
        // Modon Express (delivery). Set by the modon function; team only.
        modonId: a.string().authorization((allow) => [allow.group("ADMINS")]), // Modon's id (webhook, bulk lookup)
        modonQr: a.string().authorization((allow) => [allow.group("ADMINS")]), // Modon's order number (qr_id: edit, delete, sticker)
        modonLink: a.string().authorization((allow) => [allow.group("ADMINS")]), // sticker PDF
        modonPrice: a.integer().authorization((allow) => [allow.group("ADMINS")]), // what the driver collects
        modonFee: a.integer().authorization((allow) => [allow.group("ADMINS")]), // Modon's delivery fee
        modonStatusId: a.string().authorization((allow) => [allow.group("ADMINS")]),
        modonStatus: a.string().authorization((allow) => [allow.group("ADMINS")]),
        modonNote: a.string().authorization((allow) => [allow.group("ADMINS")]), // driver's problem note
        modonRegionId: a.integer().authorization((allow) => [allow.group("ADMINS")]),
        modonRegionName: a.string().authorization((allow) => [allow.group("ADMINS")]),
        modonSentAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        modonUpdatedAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        // Boxy (delivery). Set by the boxy function; team only.
        boxyUid: a.string().authorization((allow) => [allow.group("ADMINS")]), // Boxy's order uid (status, edit, cancel, label)
        boxyCode: a.string().authorization((allow) => [allow.group("ADMINS")]), // BXO-… number printed on the label
        boxyLink: a.string().authorization((allow) => [allow.group("ADMINS")]), // tracking page
        boxyFee: a.integer().authorization((allow) => [allow.group("ADMINS")]),
        boxyStatus: a.string().authorization((allow) => [allow.group("ADMINS")]), // Boxy status slug
        boxyStatusTitle: a.string().authorization((allow) => [allow.group("ADMINS")]),
        boxyNote: a.string().authorization((allow) => [allow.group("ADMINS")]),
        boxyRegionId: a.integer().authorization((allow) => [allow.group("ADMINS")]),
        boxyRegionName: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // false = Boxy refused cooled delivery to this area, so it went without cooling. Team only.
        boxyCooled: a.boolean().authorization((allow) => [allow.group("ADMINS")]),
        // Where the customer came from (utm_*, fbclid, referrer, landing page) as JSON, and their
        // answer to «how did you hear about us?». Team only.
        attribution: a.string().authorization((allow) => [allow.group("ADMINS")]),
        heardFrom: a.string().authorization((allow) => [allow.group("ADMINS")]),
        heardNote: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // The creator of a ?ref=<creator> link, and (Instagram DM orders) the ad id / ref the chat started from.
        creatorRef: a.string().authorization((allow) => [allow.group("ADMINS")]),
        sourceRef: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // For Meta's Conversions API (JSON: fbp, fbc, ip, user agent, page): kept so the purchase
        // can also be reported when a Qi Card payment is confirmed later. Team only.
        capi: a.string().authorization((allow) => [allow.group("ADMINS")]),
        boxySentAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        boxyUpdatedAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        boxyEvents: a.json().authorization((allow) => [allow.group("ADMINS")]), // webhook notifications for this order
        // Who delivers: MODON, or LOCAL = one of our own couriers (the Courier model), who gets
        // the order on Telegram. Team only.
        courierKind: a.string().authorization((allow) => [allow.group("ADMINS")]),
        courierId: a.string().authorization((allow) => [allow.group("ADMINS")]),
        courierName: a.string().authorization((allow) => [allow.group("ADMINS")]), // name when assigned
        // When the team received this order's cash from the delivery company (settlement), and
        // how much (what the driver collected minus the company's fee; lib/delivery-money.ts).
        courierSettledAt: a.string().authorization((allow) => [allow.group("ADMINS")]),
        courierSettledAmount: a.integer().authorization((allow) => [allow.group("ADMINS")]),
        // The delivery company's fee for this order when it differs from the usual one (a far
        // area). Internal: the customer still sees site.deliveryFee. Empty = the company's default.
        deliveryCost: a.integer().authorization((allow) => [allow.group("ADMINS")]),
        courierSentAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        courierStatus: a.string().authorization((allow) => [allow.group("ADMINS")]), // SENT | FAILED
        courierError: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // Delivery problems reported to the courier / Modon support: [{at, by, kind, text, to, via, ok}]
        issues: a.json().authorization((allow) => [allow.group("ADMINS")]),
        // The customer reviewed this delivered order (set by submitReview). Readable by the customer.
        reviewed: a.boolean(),
        reviewedAt: a.datetime(),
        // When the team last asked the customer for a review on WhatsApp, and how many times. Team only.
        reviewRequestedAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        reviewRequests: a.integer().authorization((allow) => [allow.group("ADMINS")]),
        // Coupons and credit (see lib/coupons.ts). total = subtotal - discount - creditUsed.
        subtotal: a.integer(), // jars before any discount (null on orders without one)
        discount: a.integer(), // the coupon's discount on the jars
        couponCode: a.string(),
        couponLabel: a.string(), // what the customer sees, e.g. «خصم 10%»
        coupon: a.json().authorization((allow) => [allow.group("ADMINS")]), // the coupon's rule when it was used
        cashback: a.integer(), // credit the customer earns once this order is delivered
        creditUsed: a.integer(), // credit from earlier cashback spent on this order
        // Loyalty reward used on this order (lib/rewards.ts): its points leave the balance while
        // the order is live. The discount itself is in discount / couponLabel / coupon (rule).
        pointsSpent: a.integer(),
        rewardId: a.string(),
        rewardTitle: a.string(),
        // Affiliate campaign that brought the order (link or its coupon), and the sponsor's commission. Team only.
        campaignId: a.string().authorization((allow) => [allow.group("ADMINS")]),
        campaignSlug: a.string().authorization((allow) => [allow.group("ADMINS")]),
        sponsorId: a.string().authorization((allow) => [allow.group("ADMINS")]),
        commission: a.integer().authorization((allow) => [allow.group("ADMINS")]),
        commissionPaidAt: a.string().authorization((allow) => [allow.group("ADMINS")]),
        // The customer accepted the Baghdad delivery window (6–10 pm, else next day).
        slotAccepted: a.boolean().authorization((allow) => [allow.group("ADMINS")]),
        // Baghdad delivery period the customer picked: open | eve | night (see lib/delivery-slot.ts),
        // and the day they asked for (YYYY-MM-DD, empty = earliest). Printed on the courier label.
        deliverySlot: a.string(),
        deliveryDate: a.string(),
        // Qi Card online payment: Qi's payment id (team only) and its state
        // (CREATED = waiting for the customer to pay, SUCCESS, FAILED). The customer can read the state.
        qiPaymentId: a.string().authorization((allow) => [allow.group("ADMINS")]),
        qiStatus: a.string(),
        // The customer chose to transfer to ÉLUE's Qi Card account (site.qiTransfer) and send
        // the receipt on WhatsApp. Until the team marks the order paid, the driver collects cash.
        payTransfer: a.boolean(),
        // Eatix (cashier device copy of the order). Team only.
        eatixId: a.string().authorization((allow) => [allow.group("ADMINS")]),
        eatixStatus: a.string().authorization((allow) => [allow.group("ADMINS")]), // SENT | SIMULATED | FAILED | OFF | CANCELLED
        eatixError: a.string().authorization((allow) => [allow.group("ADMINS")]),
        eatixSentAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        owner: a.string().authorization((allow) => [allow.ownerDefinedIn("owner").to(["read"]), allow.group("ADMINS")]),
      })
      // Fast lookups: a customer's orders, and orders by phone number (admin search).
      .secondaryIndexes((index) => [index("owner"), index("phone"), index("modonId"), index("qiPaymentId")])
      .authorization((allow) => [allow.ownerDefinedIn("owner").to(["read"]), allow.group("ADMINS")]),

    // A customer's review of a delivered order: one per order (the order number is the key,
    // so a second one is refused). Shown to everyone exactly as written: nobody (not even the
    // team) can edit or delete it from the app. Created only by submitReview.
    // The one exception (Apple, guideline 1.2: user content needs reporting and moderation):
    // anyone can report a review (reviewAction "report"), and the team can hide an abusive
    // COMMENT ("hide"): the stars stay, the comment moves to hiddenComment (team only) and the
    // page says a comment was hidden. "show" puts it back exactly as it was.
    Review: a
      .model({
        orderNumber: a.string().required(),
        delivery: a.integer().required(), // 1–5
        taste: a.integer().required(), // 1–5
        comment: a.string(),
        commentHidden: a.boolean(),
        hiddenComment: a.string().authorization((allow) => [allow.group("ADMINS")]),
        reportedAt: a.datetime().authorization((allow) => [allow.group("ADMINS")]),
        firstName: a.string().required(),
        flavors: a.string().array(),
        jars: a.integer(),
        // Who delivered it (Modon or the courier's name), for comparing delivery companies. Team only.
        deliveredBy: a.string().authorization((allow) => [allow.group("ADMINS")]),
        phone: a.string().authorization((allow) => [allow.group("ADMINS")]),
        owner: a.string().authorization((allow) => [allow.group("ADMINS")]),
      })
      .identifier(["orderNumber"])
      .authorization((allow) => [allow.publicApiKey().to(["read"]), allow.group("ADMINS").to(["read"])]),

    // A local delivery company / courier. The bot sends the orders assigned to it, and
    // delivery-problem reports, to its Telegram chat (a channel or group the bot is in).
    Courier: a
      .model({
        name: a.string().required(),
        telegramChatId: a.string().required(), // -100… or @channelname
        // The courier's own WhatsApp number (9647XXXXXXXXX): they log in on /courier with it,
        // see only the orders given to them, and mark them in delivery / delivered.
        phone: a.string(),
        active: a.boolean(),
        note: a.string(),
        // What this courier/company keeps per delivery (IQD), unless the order says otherwise.
        fee: a.integer(),
      })
      .authorization((allow) => [allow.group("ADMINS")]),

    // A discount code (see lib/coupons.ts for the rules). The code is the key. Team only:
    // customers check a code through the «quote» query, which never lists codes.
    Coupon: a
      .model({
        code: a.string().required(), // UPPERCASE letters/digits
        title: a.string(), // internal note: what it is for
        kind: a.string().required(), // PERCENT | FIXED | FREE_DELIVERY | FREE_JARS | CASHBACK
        value: a.integer(), // PERCENT/CASHBACK: percent; FIXED: IQD
        maxDiscount: a.integer(), // PERCENT/CASHBACK: cap in IQD
        buyQty: a.integer(), // FREE_JARS: buy this many…
        freeQty: a.integer(), // …get this many free
        minJars: a.integer(),
        startsAt: a.datetime(),
        endsAt: a.datetime(),
        maxUses: a.integer(), // all customers together (orders placed)
        perCustomer: a.integer(), // per customer (default 1)
        firstOrderOnly: a.boolean(),
        active: a.boolean(),
        campaignId: a.string(), // an affiliate campaign's code: orders using it count for that campaign
      })
      .identifier(["code"])
      .authorization((allow) => [allow.group("ADMINS")]),

    // An affiliate (influencer, partner…) who promotes ÉLUE for a commission. Team only.
    Sponsor: a
      .model({
        name: a.string().required(),
        phone: a.string(), // 9647XXXXXXXXX: their own orders earn no commission
        instagram: a.string(),
        note: a.string(),
        active: a.boolean(),
      })
      .authorization((allow) => [allow.group("ADMINS")]),

    // One promotion by a sponsor: its own link (?ref=slug), dates, coupon and commission per jar. Team only.
    Campaign: a
      .model({
        sponsorId: a.string().required(),
        name: a.string().required(),
        slug: a.string().required(), // the link code: elue-iq.com/?ref=slug
        startsAt: a.datetime(),
        endsAt: a.datetime(),
        couponCode: a.string(), // applied automatically to visitors from the link
        commissionPerJar: a.integer(), // IQD per paid jar of a delivered order
        active: a.boolean(),
        note: a.string(),
      })
      .authorization((allow) => [allow.group("ADMINS")]),

    // A gift campaign: free jars as real product lines on the order (lib/gifts.ts). Team only:
    // the shop reads the live one through «giftOffer» / «quote», placeOrder checks every rule.
    GiftCampaign: a
      .model({
        name: a.string().required(),
        active: a.boolean(),
        startsAt: a.datetime(),
        endsAt: a.datetime(),
        banner: a.string(), // Arabic line shown across the site
        products: a.string().array(), // flavors (slugs) the customer may choose as the gift
        perOrder: a.integer(), // gift jars per order (default 1)
        minPaidJars: a.integer(), // paid jars needed to qualify (default 1)
        cap: a.integer(), // gift jars available in total
        perPhone: a.integer(), // gifted orders per phone number (default 1)
      })
      .authorization((allow) => [allow.group("ADMINS")]),

    // Every notification Boxy sends to our webhook (written by the boxy function). Team only.
    BoxyEvent: a
      .model({
        at: a.datetime().required(),
        kind: a.string(), // the event / trigger name Boxy sent, as received
        orderNumber: a.string(), // ours (EL-…) when we could match it
        boxyCode: a.string(),
        title: a.string(),
        detail: a.string(),
        raw: a.string(), // the payload as received (trimmed)
      })
      .authorization((allow) => [allow.group("ADMINS")]),

    // The customer's saved delivery details ("معلوماتي" on /account).
    // One per customer; only they can read or change it, the team can read it.
    CustomerProfile: a
      .model({
        name: a.string().required(),
        province: a.string().required(),
        area: a.string().required(),
        address: a.string().required(),
        owner: a.string().authorization((allow) => [allow.owner().to(["read", "delete"]), allow.group("ADMINS").to(["read"])]),
      })
      .authorization((allow) => [allow.owner(), allow.group("ADMINS").to(["read"])]),

    // Stock switch per flavor, set by the team on /admin. No row = available.
    // Everyone can read it (the shop shows «نفدت الكمية»); only ADMINS change it.
    // Loyalty rewards customers buy with points (lib/rewards.ts). Anyone can read the list
    // (the shop shows it); only the team edits it. The server checks every use.
    Reward: a
      .model({
        title: a.string(), // empty = written from the kind and value
        kind: a.string().required(), // ORDER_OFF | PRODUCT_OFF | FREE_PRODUCT | FREE_DELIVERY
        points: a.integer().required(),
        value: a.integer(), // dinars off (ORDER_OFF, PRODUCT_OFF)
        slug: a.string(), // the flavor (PRODUCT_OFF, FREE_PRODUCT)
        minJars: a.integer(),
        active: a.boolean(),
        startsAt: a.datetime(),
        endsAt: a.datetime(),
        sort: a.integer(),
      })
      .authorization((allow) => [allow.publicApiKey().to(["read"]), allow.authenticated().to(["read"]), allow.group("ADMINS")]),

    // Points the team gives a customer by hand (or takes back: negative). By WhatsApp number.
    PointsGrant: a
      .model({
        phone: a.string().required(),
        points: a.integer().required(),
        reason: a.string(),
        createdBy: a.string(),
      })
      .secondaryIndexes((index) => [index("phone")])
      .authorization((allow) => [allow.group("ADMINS")]),

    // A team phone that turned on new-order notifications in the admin app (web push,
    // lib/push.ts): the browser's push address and keys. place-order notifies every row.
    PushSub: a
      .model({
        endpoint: a.string().required(),
        p256dh: a.string().required(),
        authKey: a.string().required(),
        device: a.string(), // "iPhone", "Android"… to tell phones apart
        addedBy: a.string(), // who turned it on (WhatsApp number)
      })
      .secondaryIndexes((index) => [index("endpoint")])
      .authorization((allow) => [allow.group("ADMINS")]),

    // A customer's phone that turned on notifications (their own web app). The customer sees and
    // deletes only their own; the team can read them. The order function sends to them.
    CustomerPush: a
      .model({
        endpoint: a.string().required(),
        p256dh: a.string().required(),
        authKey: a.string().required(),
        device: a.string(),
        giftSentAt: a.datetime(), // the app gift notification was accepted for this phone (proof it works)
        owner: a.string(), // set by the server only (customers can't create or change rows)
        // The customer's id (Cognito sub) as a plain field: the server matches and finds a
        // customer's phones by it (reads return «owner» in a shortened form).
        ownerSub: a.string(),
        visitor: a.string(), // the installed app's visitor id: its gift clock (AppStart)
        // The last notification sent to everyone (/admin «العروض والإشعارات»): at most one a day.
        lastPushAt: a.datetime(),
      })
      .secondaryIndexes((index) => [index("endpoint"), index("owner"), index("ownerSub")])
      // Written only by the server (appSubscribe): a customer can see and remove their own phones.
      .authorization((allow) => [allow.owner().to(["read", "delete"]), allow.group("ADMINS").to(["read"])]),

    // The app gift per customer (WhatsApp number): when its window opened. One per customer
    // for ever, so reinstalling the app never restarts it. Server only.
    AppGift: a
      .model({
        phone: a.string().required(),
        startedAt: a.datetime().required(),
      })
      .identifier(["phone"])
      .authorization((allow) => [allow.group("ADMINS").to(["read"])]),

    // The app gift's clock (48 h) starts the first time the installed app opens on a phone: one
    // row per installed app (its visitor id, lib/track.ts), kept by the server so reopening the
    // app never restarts it. Once the customer signs in, their number's start (AppGift) is the
    // earliest of their phones, so reinstalling doesn't restart it either.
    AppStart: a
      .model({
        visitor: a.string().required(),
        startedAt: a.datetime().required(),
        phone: a.string(),
      })
      .identifier(["visitor"])
      .authorization((allow) => [allow.group("ADMINS").to(["read"])]),

    // Team-only prices, never shown to customers: the default wholesale jar price (lib/wholesale.ts).
    WholesaleSetting: a
      .model({
        price: a.integer().required(),
      })
      .authorization((allow) => [allow.group("ADMINS")]),

    ProductSetting: a
      .model({
        slug: a.string().required(),
        available: a.boolean().required(),
        // Taken off the shop (kept in the system; the team can still sell it). lib/product-settings.ts
        hidden: a.boolean(),
        // Dinars off each jar (not a percentage), shown to customers as the old price crossed out.
        discount: a.integer(),
        // Everything about the product, set on /admin «المنتجات» (lib/products.ts reads only these;
        // nothing about a product is in the code). The slug is the product's permanent id:
        // renaming changes only the names shown (old orders keep the names they were placed with).
        nameAr: a.string(),
        nameEn: a.string(),
        price: a.integer(),
        line: a.string(), // "truffle" | "chocolate"
        images: a.string().array(), // photo URLs, the main one first
        description: a.string(), // first line = the short taste line
        points: a.string().array(), // the bullet points under the description
        kcal: a.string(), // «38» or a range «28–45»; empty = not calculated (no number shown)
        kcalPer: a.string(), // "piece" | "10g" | "100g"
        carbs: a.float(), // grams, for the same amount as kcal (shown to customers with diabetes)
        sugars: a.float(),
        size: a.string(), // e.g. «العبوة ≈ 92 غ»
        nutritionImage: a.string(),
        ingredients: a.string(),
        allergens: a.string().array(), // lib/care.ts Allergen
        color: a.string(), // tile colour when there's no photo, #rrggbb
        comingSoon: a.boolean(),
        // No longer used (every product is now set here). Kept because app versions already on
        // phones still ask for it: a field removed from the schema would break their reads.
        custom: a.boolean(),
        sort: a.integer(),
      })
      .identifier(["slug"])
      .authorization((allow) => [allow.publicApiKey().to(["read"]), allow.group("ADMINS")]),

    // ---- Knowing our customers (amplify/functions/customers) ----------------------------
    // One record per customer (WhatsApp number), made at their first sign-in and kept up to
    // date by the server: when they come, where from, what they look at, their care answers
    // (allergies, diabetes: optional, theirs to change or clear) and the team's own tags.
    // Order totals are read from the orders themselves. Team read only; the server writes.
    Customer: a
      .model({
        phone: a.string().required(),
        ownerSub: a.string(), // their account (Cognito sub)
        name: a.string(),
        firstSeenAt: a.datetime(),
        lastSeenAt: a.datetime(),
        signIns: a.integer(),
        visits: a.integer(), // browsing sessions
        views: a.integer(), // product pages opened
        carts: a.integer(), // times they added to the cart
        lastCartAt: a.datetime(),
        viewed: a.json(), // { slug: times opened }
        firstSource: a.string(), // how they first came (lib/customers.ts sourceOf)
        lastSource: a.string(),
        appAt: a.datetime(), // first opened the installed app
        allergies: a.string().array(),
        diabetes: a.boolean(),
        careAt: a.datetime(), // when they answered (also «none»)
        tags: a.string().array(), // the team's own tags
        note: a.string(), // the team's note about them
        lastPushAt: a.datetime(), // last marketing notification (one a day at most)
      })
      .identifier(["phone"])
      .secondaryIndexes((index) => [index("ownerSub")])
      .authorization((allow) => [allow.group("ADMINS").to(["read"])]),

    // What visitors do on the site, one row per action (lib/track.ts). A visitor is a browser;
    // `phone` is filled once they sign in (earlier rows of the same browser are linked then).
    CustomerEvent: a
      .model({
        visitor: a.string().required(),
        phone: a.string(),
        type: a.string().required(),
        at: a.datetime().required(),
        slug: a.string(), // product
        path: a.string(),
        source: a.string(),
        value: a.integer(), // quantity, total…
        data: a.string(), // anything else, short
      })
      .secondaryIndexes((index) => [index("phone").sortKeys(["at"]), index("visitor").sortKeys(["at"])])
      .authorization((allow) => [allow.group("ADMINS").to(["read"])]),

    // A notification the team sent to a group of customers (by tag), and how it went.
    // The offer pop-up in the app (/admin «العروض والإشعارات»): one picture; a tap opens `link`
    // (a page of the shop: /products/<slug>, /#chocolate, /order…). The app shows the newest active
    // one whose dates have started and not ended, once per phone (native/src/components/PromoPopup).
    Promo: a
      .model({
        title: a.string().required(), // for the team only
        image: a.string().required(),
        link: a.string(),
        active: a.boolean().required(),
        startsAt: a.datetime(),
        endsAt: a.datetime(),
      })
      .authorization((allow) => [allow.publicApiKey().to(["read"]), allow.group("ADMINS")]),

    PushCampaign: a
      .model({
        title: a.string().required(),
        body: a.string().required(),
        url: a.string(),
        tags: a.string().array(), // ["all"]: every phone with notifications on
        createdBy: a.string(),
        customers: a.integer(), // customers in the group
        phones: a.integer(), // their devices with notifications on
        sent: a.integer(),
        failed: a.integer(),
        skipped: a.integer(), // had a notification in the last day
        opens: a.integer(),
      })
      .authorization((allow) => [allow.group("ADMINS").to(["read"])]),

    PlaceOrderResult: a.customType({
      id: a.string().required(),
      orderNumber: a.string().required(),
      createdAt: a.string().required(),
      telegramSent: a.boolean().required(),
      // Online payment: where to send the customer to pay (Qi Card).
      payUrl: a.string(),
      // The order was placed without the gift the customer chose: why (lib/gifts.ts GiftDrop).
      giftNote: a.string(),
    }),

    QiConfirmResult: a.customType({
      orderNumber: a.string().required(),
      status: a.string().required(), // CREATED | SUCCESS | FAILED
      paid: a.boolean().required(),
    }),

    placeOrder: a
      .mutation()
      .arguments({
        name: a.string().required(),
        province: a.string().required(),
        area: a.string().required(),
        address: a.string().required(),
        note: a.string(),
        phone2: a.string(), // optional second phone number (any Iraqi format)
        source: a.string(),
        items: a.json().required(),
        // Team only: place the order for this customer (WhatsApp number).
        customerPhone: a.string(),
        cashierOrderId: a.string(),
        // Team only: customer already paid for the jars (driver collects delivery only).
        paid: a.boolean(),
        paidNote: a.string(),
        // Team only: ÉLUE covers the delivery (driver collects jars only).
        freeDelivery: a.boolean(),
        // Team only: customer already paid the delivery fee (driver collects jars only).
        deliveryPaid: a.boolean(),
        // Team only: how it was paid in advance (QI | ZAINCASH | OTHER | GIFT) and its number.
        payMethod: a.string(),
        payRef: a.string(),
        // The customer accepted the Baghdad delivery window.
        slotAccepted: a.boolean(),
        // Baghdad only: delivery period (open | eve | night) and the wanted day (YYYY-MM-DD).
        deliverySlot: a.string(),
        deliveryDate: a.string(),
        // Team only: record the order under this earlier day (YYYY-MM-DD, Baghdad); default today.
        orderDate: a.string(),
        // Team only: "WHOLESALE" = a B2B order; each item then carries its jar price (items[].price).
        saleType: a.string(),
        // A loyalty reward to use on this order (Reward id). Replaces any discount code.
        rewardId: a.string(),
        businessName: a.string(),
        // The customer pays now with Qi Card instead of cash to the driver.
        payOnline: a.boolean(),
        payTransfer: a.boolean(),
        // Discount code, and the affiliate campaign the customer came from (?ref=…).
        couponCode: a.string(),
        ref: a.string(),
        // Marketing: the saved campaign details (JSON), «how did you hear about us?», and
        // the browser's Meta cookies (JSON) for the Conversions API.
        attribution: a.string(),
        heardFrom: a.string(),
        heardNote: a.string(),
        sourceRef: a.string(), // Instagram DM flow only (honored for team callers)
        tracking: a.string(),
        // Gift jars: [{slug, qty}] and the campaign they are for (the team may send "manual").
        gifts: a.json(),
        giftCampaignId: a.string(),
        marketingConsent: a.boolean(),
        // Sent only from the installed app with notifications on: this phone's notification
        // address. The app gift (free delivery) works only with it (see place-order findDeal).
        appDevice: a.string(),
      })
      .returns(a.ref("PlaceOrderResult"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    // After the customer comes back from Qi's page: asks Qi what happened to the payment
    // (the signed notification does the same, this is the safety net) and updates the order.
    qiConfirm: a
      .mutation()
      .arguments({ orderNumber: a.string().required() })
      .returns(a.ref("QiConfirmResult"))
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    // The customer's review of a delivered order (checked on the server: their own, delivered, not reviewed yet).
    // Prices a cart on the server: coupon, credit, delivery. Used by the checkout as the
    // customer types a code. Signed-in customers also get their credit and personal limits.
    quote: a
      .query()
      // phone: the team pricing an order for this customer (ignored for anyone else).
      .arguments({ items: a.json().required(), couponCode: a.string(), ref: a.string(), province: a.string(), phone: a.string(), rewardId: a.string(), appDevice: a.string() })
      .returns(a.json())
      .authorization((allow) => [allow.publicApiKey(), allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    // The signed-in customer's points (earned, waiting, spent, given by the team, balance),
    // or a customer's points for the team (phone). lib/loyalty.ts
    // Sends a test notification to one team phone (by its push address). The team only.
    pushTest: a
      .mutation()
      .arguments({ endpoint: a.string().required() })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(placeOrder)),

    // The thank-you code for a customer who turned on notifications (needs a saved phone).
    // Saves this phone's notifications (web push), also before the visitor signs in; signed in,
    // it links the phone to the account. Returns the app gift code when the gift is on.
    appSubscribe: a
      .mutation()
      .arguments({
        endpoint: a.string().required(),
        p256dh: a.string().required(),
        authKey: a.string().required(),
        device: a.string(),
        installed: a.boolean(), // opened from the Home Screen (the gift is for the installed app only)
        visitor: a.string(), // the installed app's visitor id (its gift clock, AppStart)
      })
      .returns(a.json())
      .authorization((allow) => [allow.publicApiKey(), allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    appGift: a
      .mutation()
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    myPoints: a
      .query()
      .arguments({ phone: a.string() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    // The live gift campaign as the shop shows it (banner, flavors to choose from), or null.
    giftOffer: a
      .query()
      .returns(a.json())
      .authorization((allow) => [allow.publicApiKey(), allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    // Admin: gift campaigns. status (units used / left), setGifts (gift lines of an order),
    // sync (after an order is cancelled or reopened: give back or take its gift units).
    giftAdmin: a
      .mutation()
      .arguments({ action: a.string().required(), campaignId: a.string(), orderId: a.string(), gifts: a.json() })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(placeOrder)),

    // A visitor arrived from an affiliate link (?ref=slug): counts the visit and returns the
    // campaign's coupon so the checkout can apply it. Never returns commissions or sponsors.
    campaignVisit: a
      .mutation()
      .arguments({ ref: a.string().required() })
      .returns(a.json())
      .authorization((allow) => [allow.publicApiKey(), allow.authenticated()])
      .handler(a.handler.function(placeOrder)),

    // Admin: visits per campaign link.
    campaignStats: a
      .query()
      .arguments({ slugs: a.string().array().required() })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(placeOrder)),

    submitReview: a
      .mutation()
      .arguments({
        orderNumber: a.string().required(),
        delivery: a.integer().required(),
        taste: a.integer().required(),
        comment: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(submitReview)),

    // A review: "report" (anyone: alerts the team), "hide" / "show" its comment (team only).
    reviewAction: a
      .mutation()
      .arguments({ action: a.string().required(), orderNumber: a.string().required(), reason: a.string() })
      .returns(a.json())
      .authorization((allow) => [allow.publicApiKey(), allow.authenticated()])
      .handler(a.handler.function(submitReview)),

    // The local courier's app (/courier): their orders, and in delivery / delivered. Checked on the
    // server: the caller's WhatsApp number must belong to an active courier, and the order to them.
    courierApp: a
      .mutation()
      .arguments({
        action: a.string().required(), // mine | get | status
        orderNumber: a.string(),
        status: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(courierApp)),

    // Modon actions from the admin: regions, send, update, delete, refresh.
    modon: a
      .mutation()
      .arguments({
        action: a.string().required(),
        orderId: a.string(),
        cityId: a.integer(),
        regionId: a.integer(),
        regionName: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(modon)),

    // Boxy actions from the admin: regions, send, update, cancel, label, refresh.
    boxy: a
      .mutation()
      .arguments({
        action: a.string().required(),
        orderId: a.string(),
        province: a.string(),
        regionId: a.integer(),
        regionName: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(boxy)),

    // Local couriers (Telegram) from the admin: assign / resend / unassign an order,
    // report a delivery problem, test a chat, cancel notice.
    dispatch: a
      .mutation()
      .arguments({
        action: a.string().required(),
        orderId: a.string(),
        courierId: a.string(),
        chatId: a.string(),
        kind: a.string(),
        text: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(dispatch)),

    // Eatix actions from the admin: send (again), cancel.
    // Signed in: «this is me» (on sign-in and when the app opens). Makes or updates the
    // customer record, links this browser's earlier activity, returns their care answers.
    customerHello: a
      .mutation()
      .arguments({ visitor: a.string(), attribution: a.json(), installed: a.boolean(), name: a.string(), fresh: a.boolean() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(customers)),

    // The customer's care answers (allergies, diabetes). Empty lists clear them.
    customerCare: a
      .mutation()
      .arguments({ allergies: a.string().array(), diabetes: a.boolean() })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(customers)),

    // The customer deletes their own account (حسابي ← حذف الحساب). Required by the App Store and
    // Google Play. Orders stay for accounting.
    deleteMyAccount: a
      .mutation()
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(customers)),

    // The installed app: its gift clock (starts at its first open; the customer's earliest phone
    // once they are signed in), whether the gift was already used. Signed in or not.
    appGiftStatus: a
      .mutation()
      .arguments({ visitor: a.string().required() })
      .returns(a.json())
      .authorization((allow) => [allow.publicApiKey(), allow.authenticated()])
      .handler(a.handler.function(customers)),

    // Activity from the site (lib/track.ts), a few actions at a time. Signed in or not.
    track: a
      .mutation()
      .arguments({ visitor: a.string().required(), events: a.json().required() })
      .returns(a.json())
      .authorization((allow) => [allow.publicApiKey(), allow.authenticated()])
      .handler(a.handler.function(customers)),

    // Team: customers with their tags (list), one customer with their activity (get), the team's
    // tags and note (setTags), notifications to a group: reach (pushPreview), send (pushSend).
    customerAdmin: a
      .mutation()
      .arguments({
        action: a.string().required(),
        phone: a.string(),
        tags: a.string().array(),
        note: a.string(),
        title: a.string(),
        body: a.string(),
        url: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(customers)),

    eatix: a
      .mutation()
      .arguments({ action: a.string().required(), orderId: a.string() })
      .returns(a.json())
      .authorization((allow) => [allow.group("ADMINS")])
      .handler(a.handler.function(eatix)),
  })
  .authorization((allow) => [allow.resource(placeOrder), allow.resource(modon), allow.resource(boxy), allow.resource(eatix), allow.resource(dispatch), allow.resource(submitReview), allow.resource(courierApp), allow.resource(customers)]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: "userPool",
    // Public read of ProductSetting only. Amplify API keys last up to 365 days:
    // to renew, redeploy after changing expiresInDays (the shop treats a
    // failed read as "available", and orders are still checked on the server).
    apiKeyAuthorizationMode: { expiresInDays: 365 },
  },
});
