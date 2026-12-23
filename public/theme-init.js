try {
  const saved = localStorage.getItem('hris_pbq_dark_mode_v1');
  const dark = saved === null
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : saved === 'true' || saved === '"true"';
  document.documentElement.classList.toggle('dark', dark);
} catch {
  // Continue without a saved theme if storage is unavailable.
}
