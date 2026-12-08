import type { Metadata } from "next";
import { site } from "@/lib/site";

// The privacy policy: required by Google Play (store listing and inside the app) and by the
// App Store. It must say what the store really does with data, so keep it in step with the code:
// sign-in (lib/auth-flow), orders (place-order), care answers (lib/care), tracking (lib/track),
// push (lib/app-push), Meta (lib/pixel, place-order/meta), couriers, Qi, Eatix, Telegram.
export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "شنو المعلومات اللي تجمعها ÉLUE، ليش، ووين تروح.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "8 كانون الأول 2026";
const UPDATED_EN = "8 December 2026";

export default function PrivacyPage() {
  const wa = `https://wa.me/${site.whatsappNumber}`;
  return (
    <section className="panel-page privacy">
      <h1>سياسة الخصوصية</h1>
      <p className="privacy__date">آخر تحديث: {UPDATED}</p>

      <h2>شنو المعلومات اللي نجمعها</h2>
      <ul>
        <li>
          <strong>رقم الواتساب</strong>: للدخول (نرسل رمز على واتساب) وللتواصل وياكم بخصوص طلبكم.
        </li>
        <li>
          <strong>الاسم والعنوان والمحافظة</strong>: حتى نوصل الطلب.
        </li>
        <li>
          <strong>الطلبات</strong>: شنو طلبتوا، المبلغ، وطريقة الدفع. الدفع بالبطاقة يصير بصفحة Qi Card، وإحنا ما نشوف رقم
          البطاقة.
        </li>
        <li>
          <strong>الحساسية والسكري (اختياري)</strong>: إذا اخترتوها، حتى ننبهكم إذا منتج ما يناسبكم، ويشوفها فريق التجهيز ويا
          طلبكم. تكدرون تمسحوها من «حسابي» بأي وقت.
        </li>
        <li>
          <strong>استخدام الموقع</strong>: الصفحات والمنتجات اللي شفتوها، السلة، ومن وين وصلتوا لنا (إعلان، رابط، إنستغرام).
          نحفظ رقم تعريف للجهاز بالمتصفح حتى نربط هالمعلومات بحسابكم.
        </li>
        <li>
          <strong>الإشعارات</strong>: إذا شغلتوها، نحفظ اشتراك الجهاز حتى نرسل لكم إشعارات.
        </li>
        <li>
          <strong>التقييمات</strong>: اللي تكتبوها عن المنتجات تظهر بصفحة التقييمات.
        </li>
      </ul>

      <h2>ليش نستخدمها</h2>
      <ul>
        <li>نجهز الطلب ونوصله، ونتواصل وياكم عليه.</li>
        <li>ننبهكم إذا المنتج بيه شي ما يناسبكم.</li>
        <li>نرسل الإشعارات اللي وافقتوا عليها (إشعار تسويقي واحد باليوم كحد أقصى).</li>
        <li>نحسن الموقع ونعرف أي إعلان يجيب طلبات.</li>
      </ul>

      <h2>منو يشوفها</h2>
      <ul>
        <li>
          <strong>فريق ÉLUE</strong>: لتجهيز الطلبات وخدمتكم، عن طريق نظام الكاشير (Eatix) ومجموعة الفريق على Telegram.
        </li>
        <li>
          <strong>شركات التوصيل</strong>: الاسم والرقم والعنوان والطلب، حتى يوصلون.
        </li>
        <li>
          <strong>Qi Card</strong>: لما تدفعون بالبطاقة.
        </li>
        <li>
          <strong>Meta (فيسبوك وإنستغرام)</strong>: نرسل لهم الشراء ورقم الهاتف مشفر (hash) حتى نقيس الإعلانات. أجوبة
          الحساسية والسكري ما تنرسل لأي جهة إعلانية أبداً.
        </li>
        <li>
          <strong>Amazon Web Services</strong>: الموقع ومعلوماته محفوظة على خوادمهم بألمانيا.
        </li>
      </ul>
      <p>ما نبيع معلوماتكم لأي أحد.</p>

      <h2>إلى متى نحتفظ بيها</h2>
      <p>نحتفظ بمعلومات الحساب والطلبات طول ما حسابكم موجود، وبقدر ما نحتاجها للحسابات والفواتير.</p>

      <h2>حقوقكم</h2>
      <ul>
        <li>
          تكدرون تطلبون نسخة من معلوماتكم، أو تعديلها، أو حذف حسابكم ومعلوماتكم، برسالة على{" "}
          <a href={wa} target="_blank" rel="noopener noreferrer">
            واتساب <span dir="ltr">{site.whatsappDisplay}</span>
          </a>
          .
        </li>
        <li>تطفّون الإشعارات من إعدادات الجهاز بأي وقت.</li>
        <li>تمسحون أجوبة الحساسية والسكري من «حسابي».</li>
      </ul>

      <h2>الأطفال</h2>
      <p>الموقع والتطبيق مو موجهين للأطفال تحت 13 سنة، وما نجمع معلومات عنهم عن قصد.</p>

      <h2>التواصل</h2>
      <p>
        أي سؤال عن خصوصيتكم:{" "}
        <a href={wa} target="_blank" rel="noopener noreferrer">
          واتساب <span dir="ltr">{site.whatsappDisplay}</span>
        </a>{" "}
        أو إنستغرام{" "}
        <a href={site.instagramUrl} target="_blank" rel="noopener noreferrer" dir="ltr">
          {site.instagramHandle}
        </a>
        .
      </p>

      <div className="privacy__en" dir="ltr" lang="en">
        <h2>Privacy Policy (English)</h2>
        <p className="privacy__date">Last updated: {UPDATED_EN}</p>
        <p>
          ÉLUE (elue-iq.com and the ÉLUE app) collects: your WhatsApp number (sign-in code and order contact); your name,
          address and province (delivery); your orders and payment status (card payments happen on Qi Card&apos;s page; we never
          see card numbers); optional allergy and diabetes answers (to warn you about products, visible to our preparation
          team, removable any time in your account); how you use the site (pages and products viewed, cart, where you came
          from), linked by a device ID stored in your browser; your notification subscription if you turn notifications on;
          and reviews you write.
        </p>
        <p>
          We use it to prepare and deliver orders, contact you about them, warn you about allergens, send notifications you
          agreed to (at most one marketing notification a day), improve the site and measure our ads.
        </p>
        <p>
          It is shared with: our team (through our cashier system, Eatix, and our team chat on Telegram); delivery companies
          (name, phone, address and order); Qi Card for card payments; Meta (Facebook/Instagram), which receives purchases with
          your phone number hashed, to measure ads (allergy and diabetes answers are never sent to any advertising platform);
          and Amazon Web Services, which hosts the site and its data in Germany. We do not sell your data.
        </p>
        <p>
          We keep account and order data while your account exists and as long as needed for accounting. You can ask for a
          copy, a correction, or deletion of your account and data by messaging us on WhatsApp ({site.whatsappDisplay}). You can
          turn notifications off in your device settings. The site and app are not directed at children under 13.
        </p>
      </div>
    </section>
  );
}
