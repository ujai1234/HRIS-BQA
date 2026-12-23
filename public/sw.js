// Service Worker for Baitul Qur'an Al-Ikhwan Push & Local Device Notifications
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Handle incoming push events
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      const payload = event.data.json();
      if (payload && typeof payload === 'object' && !Array.isArray(payload)) data = payload;
    } catch {
      data = { title: "Baitul Qur'an Al-Ikhwan", body: event.data.text() };
    }
  }

  const title = data.title || "Baitul Qur'an Al-Ikhwan";
  const options = {
    body: data.body || '',
    icon: '/logo.jpeg',
    badge: '/logo.jpeg',
    tag: data.tag || 'bqa-notification',
    renotify: false,
    data: {
      url: data.url || '/dashboard/guru'
    }
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If any client window is actively visible, suppress OS push notification to avoid spam
      const isAnyVisible = clientList.some((c) => c.visibilityState === 'visible');
      if (isAnyVisible) {
        return;
      }
      return self.registration.showNotification(title, options);
    })
  );
});

// Treat push payload URLs as data; only open this app's own pages.
function notificationDestination(value) {
  const fallback = new URL('/dashboard/guru', self.location.origin).href;
  if (typeof value !== 'string' || !value) return fallback;
  try {
    const candidate = new URL(value, self.location.origin);
    return candidate.origin === self.location.origin
      && candidate.protocol === self.location.protocol
      && !candidate.username && !candidate.password
      ? candidate.href : fallback;
  } catch {
    return fallback;
  }
}

async function openNotificationDestination(url) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    if (typeof client.navigate !== 'function') continue;
    try {
      const target = await client.navigate(url);
      if (target) return await target.focus();
    } catch {
      // A tab can close during navigation; try the next one or open a new tab.
    }
  }
  return self.clients.openWindow?.(url);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openNotificationDestination(notificationDestination(event.notification.data?.url)));
});
