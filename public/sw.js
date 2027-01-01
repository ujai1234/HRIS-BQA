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

// Only handle document navigation. Never cache requests, queue writes or
// substitute a page for an API response (including authentication failures).
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/api(?:\/|$)/i.test(url.pathname)) return;
  event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => new Response(
    `<!doctype html>
    <html lang="id"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>HRIS BQA · Offline</title>
    <style>
      body{margin:0;display:grid;place-items:center;min-height:100vh;background:#eff7f4;color:#103c33;font:1rem/1.55 system-ui}
      main{max-width:25rem;padding:2rem}h1{font-size:1.6rem;line-height:1.25}
      a{display:inline-block;background:#006859;color:white;border-radius:1rem;padding:.8rem 1.4rem;text-decoration:none}
    </style>
    <main><strong>HRIS BQA</strong><h1>Belum dapat terhubung</h1>
    <p>Periksa koneksi internet Anda. Data dan layanan hanya tersedia saat terhubung ke server.</p>
    <a href="/">Coba lagi</a></main></html>`,
    { status: 503, headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'sha256-Emd28kbzifWRQ697aJWX1q8kdlXCqACRAgHjiKv+EIE='; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    } }
  )));
});
