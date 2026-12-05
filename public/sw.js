// Service worker for the customer's ÉLUE app (scope: /). Only shows notifications
// (web push from place-order: «we got your order»…) and opens the right page when tapped.
// It never touches pages or data. The team's own worker is /admin-sw.js (scope /admin).

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch {
    msg = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(msg.title || "ÉLUE", {
      body: msg.body || "",
      icon: "/app/v2/icon-192.png",
      tag: msg.tag || undefined,
      renotify: Boolean(msg.tag),
      lang: "ar",
      dir: "rtl",
      data: { url: msg.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => w.url.startsWith(self.location.origin) && !w.url.includes("/admin"));
      if (open) {
        await open.focus();
        if ("navigate" in open) await open.navigate(url).catch(() => {});
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
