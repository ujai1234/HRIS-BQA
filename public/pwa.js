(() => {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    .catch(() => console.warn('Mode offline belum tersedia.'));

  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;

  const root = document.documentElement;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    root.classList.add('pwa-ios');
  }

  function showGuide() {
    root.classList.add('pwa-guide');
  }
  showGuide();

  let pending;
  function reset() {
    pending = null;
    root.classList.remove('pwa-ready', 'pwa-guide');
  }
  window.addEventListener('beforeinstallprompt', event => {
    if (!event.isTrusted) return;
    event.preventDefault();
    reset();
    pending = event;
    root.classList.add('pwa-ready');
  });
  window.addEventListener('appinstalled', reset);
  // Login screens may mount after the browser sends its one-use prompt.
  document.addEventListener('click', async event => {
    if (!pending || !event.isTrusted || !event.target.closest?.('[data-pwa-install]')) return;
    const prompt = pending;
    reset();
    try {
      const choice = await prompt.prompt();
      if (choice?.outcome === 'dismissed') showGuide();
    } catch {
      showGuide();
    }
  });
})();
