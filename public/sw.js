// Push only: no fetch handler or offline cache to interfere with SPA updates.
self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    /* Still show a visible notification. */
  }
  event.waitUntil(
    self.registration.showNotification(payload?.title || 'Pei了U來 麻將館', {
      body: payload?.body || '有新的更新。',
      icon: /*season-notification-icon*/ '/icon-192.png',
      tag: payload?.tag,
      data: { url: payload?.url || '/sessions' },
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      let url = new URL('/sessions', self.location.origin);
      try {
        const target = new URL(event.notification.data?.url, self.location.origin);
        if (target.origin === self.location.origin) url = target;
      } catch {
        /* Use the lobby. */
      }
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if (new URL(client.url).origin === url.origin && 'navigate' in client) {
          await client.navigate(url.href);
          await client.focus();
          return;
        }
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
