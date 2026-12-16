import type { Metadata, Viewport } from "next";
import { CartBar } from "@/components/CartBar";
// Fonts are self-hosted (no request to Google): Cairo for Arabic, Bodoni Moda for English display.
import "@fontsource-variable/cairo/wght.css";
import "@fontsource-variable/bodoni-moda/opsz.css";
import "@fontsource-variable/bodoni-moda/opsz-italic.css";
import "./globals.css";
import { CartProvider } from "@/components/CartProvider";
import { ToastProvider } from "@/components/Toast";
import { AuthProvider } from "@/components/AuthProvider";
import { StockProvider } from "@/components/StockProvider";
import { Header } from "@/components/Header";
import { NativeAppBridge } from "@/components/NativeAppBridge";
import { Footer } from "@/components/Footer";
import { ColdBanner } from "@/components/ColdBanner";
import { GiftBanner } from "@/components/GiftBanner";
import { MetaPixel } from "@/components/MetaPixel";
import { ChromeGate } from "@/components/ChromeGate";
import { ActivityIndicator } from "@/components/ActivityIndicator";
import { AppWelcome } from "@/components/AppWelcome";
import { AppOfferBanner } from "@/components/AppOfferBanner";
import { CustomerProvider } from "@/components/CustomerProvider";
import { CareAsk } from "@/components/CareAsk";
import { AppGiftProvider } from "@/components/AppGiftProvider";
import { site, siteUrl } from "@/lib/site";
import { tryLoadCatalog } from "@/lib/catalog-server";

const description =
  "ترافل شوكولاتة قليل السعرات ومحسوبها، بلا سكر مضاف. أربع نكهات، وسعرات كل قطعة مدوّنة على العلبة. التوصيل لكل محافظات العراق.";

// Anything that isn't the live site (the dev copy, a local build) is marked and hidden from search.
const TEST_COPY = process.env.NEXT_PUBLIC_STAGE !== "amplify";

export const metadata: Metadata = {
  ...(TEST_COPY ? { robots: { index: false, follow: false } } : {}),
  metadataBase: new URL(siteUrl()),
  title: { default: "ÉLUE — Chocolate Truffles", template: "%s — ÉLUE" },
  description,
  alternates: { canonical: "/" },
  openGraph: {
    title: "ÉLUE — Chocolate Truffles",
    description: "سعرات قليلة ومتعة أكبر",
    url: "/",
    locale: "ar_IQ",
    type: "website",
    siteName: "ÉLUE",
    images: [{ url: "/hero/og.jpg", width: 1200, height: 630, alt: "ÉLUE chocolate truffle" }],
  },
  twitter: { card: "summary_large_image", images: ["/hero/og.jpg"] },
  ...(site.metaDomainVerification ? { other: { "facebook-domain-verification": site.metaDomainVerification } } : {}),
  // Safari on iPhone shows its own «Open / Get» banner for the ÉLUE app at the top.
  itunes: { appId: site.appStoreId },
};

export const viewport: Viewport = {
  themeColor: "#F5EFE6",
  // The iPhone app (mobile/) draws the page under the clock and battery: "cover" lets the page
  // know how much room the notch takes (env(safe-area-inset-top)), and the header leaves it free.
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Never fails here (the admin and order pages must open even then): the shop pages load it themselves.
  const catalogRows = await tryLoadCatalog();
  return (
    <html lang="ar" dir="rtl">
      <body>
        {TEST_COPY && (
          <div className="stage-banner" role="note">
            نسخة التطوير — للتجربة فقط. الطلبات هنا لا تصل إلى الفريق ولا إلى مدن.
          </div>
        )}
        <MetaPixel />
        <ActivityIndicator />
        <ToastProvider>
          <AuthProvider>
            <CustomerProvider>
            <AppGiftProvider>
            <StockProvider initialRows={catalogRows}>
              <CartProvider>
                <NativeAppBridge />
                <Header />
                <ChromeGate>
                  <ColdBanner />
                  <GiftBanner />
                  <AppOfferBanner />
                </ChromeGate>
                <main>{children}</main>
                <ChromeGate>
                  <Footer />
                  <CartBar />
                  <AppWelcome />
                  <CareAsk />
                </ChromeGate>
              </CartProvider>
            </StockProvider>
            </AppGiftProvider>
            </CustomerProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
