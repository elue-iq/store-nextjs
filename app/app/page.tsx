import type { Metadata } from "next";
import { InstallGuide } from "@/components/InstallGuide";

// elue-iq.com/app: the link in the «download our app» video and bio. Shows the steps for the
// visitor's own phone (iPhone, Android, or inside Instagram's browser first).
export const metadata: Metadata = {
  title: "تطبيق ÉLUE",
  description: "نزّلوا تطبيق ÉLUE على موبايلكم، فعّلوا الإشعارات، وخذوا توصيل مجاني على طلبكم الجاي.",
  alternates: { canonical: "/app" },
};

export default function AppPage() {
  return <InstallGuide />;
}
