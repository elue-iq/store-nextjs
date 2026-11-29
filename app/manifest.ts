import type { MetadataRoute } from "next";

// ÉLUE as an app on the customer's phone (Add to Home Screen / Install). Only the shop;
// the team's admin app has its own manifest (public/admin-app).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ÉLUE",
    short_name: "ÉLUE",
    description: "ÉLUE: ترافل بسعرات محسوبة.",
    lang: "ar",
    dir: "rtl",
    start_url: "/?utm_source=app&utm_medium=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#F5EFE6",
    theme_color: "#F5EFE6",
    icons: [
      { src: "/app/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
