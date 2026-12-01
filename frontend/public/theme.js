// Runs before first paint so the page never flashes the wrong look: light or dark, and the accent color.
(function () {
  var t = null, a = null;
  try { t = localStorage.getItem('theme'); a = localStorage.getItem('accent'); } catch (e) {}
  var accents = ['blue', 'purple', 'pink', 'orange', 'green', 'graphite']; // keep in step with src/lib/theme.ts
  document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = t === 'dark' ? 'dark' : 'light'; // the page's first canvas matches, with no dark flash
  document.documentElement.dataset.accent = accents.indexOf(a) > -1 ? a : 'blue';
})();
