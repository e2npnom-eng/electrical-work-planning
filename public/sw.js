/* Service worker: รับแจ้งเตือน (Web Push) และเปิดแผนงานเมื่อกดที่แจ้งเตือน — ไม่แคชหน้าเว็บ */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => { /* ผ่านตามปกติ (ต้องมีตัวรับนี้เพื่อให้ติดตั้งแอปได้) */ });

self.addEventListener("push", event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : "" }; }
  const title = d.title || "ปฏิทินแผนงาน ผปบ.กฟจ.นครพนม";
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    data: { url: d.url || "/calendar" }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/calendar", self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        try { await c.navigate(target); } catch { /* ignore */ }
        return c.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});
