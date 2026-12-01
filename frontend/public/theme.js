// Runs before first paint so the page never flashes the wrong look: light, dark or mixed, and the accent color.
(function () {
  var t = null, a = null;
  try { t = localStorage.getItem('theme'); a = localStorage.getItem('accent'); } catch (e) {}
  var accents = ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'graphite']; // keep in step with src/lib/theme.ts
  document.documentElement.dataset.theme = t === 'dark' || t === 'mixed' ? t : 'light';
  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = t === 'dark' ? 'dark' : 'light'; // the page's first canvas matches (Mixed pages are light), with no flash
  document.documentElement.dataset.accent = accents.indexOf(a) > -1 ? a : 'blue';
})();
