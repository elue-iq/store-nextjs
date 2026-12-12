import { defineStorage } from "@aws-amplify/backend";

// Product photos uploaded on /admin «المنتجات» (products/*). The team (ADMINS) uploads; everyone
// reads them through the photos CDN (backend.ts), so the website, the app and Telegram can show
// them by plain URL. Files are never deleted from here: a removed photo only leaves the product.
export const storage = defineStorage({
  name: "eluePhotos",
  access: (allow) => ({
    "products/*": [allow.groups(["ADMINS"]).to(["read", "write"])],
  }),
});
