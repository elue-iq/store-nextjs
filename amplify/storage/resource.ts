import { defineStorage } from "@aws-amplify/backend";

// Photos uploaded on /admin: products («المنتجات», products/*) and the app's offer pop-ups
// («العروض والإشعارات», promos/*). The team (ADMINS) uploads; everyone reads them through the
// photos CDN (backend.ts), so the website, the app and Telegram can show them by plain URL.
// Files are never deleted from here: a removed photo only leaves the product or offer.
export const storage = defineStorage({
  name: "eluePhotos",
  access: (allow) => ({
    "products/*": [allow.groups(["ADMINS"]).to(["read", "write"])],
    "promos/*": [allow.groups(["ADMINS"]).to(["read", "write"])],
  }),
});
