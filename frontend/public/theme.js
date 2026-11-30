// Runs before first paint so the page never flashes the wrong look: light or dark, and the accent color.
(function () {
  var t = null, a = null;
  try { t = localStorage.getItem('theme'); a = localStorage.getItem('accent'); } catch (e) {}
  var accents = ['blue', 'purple', 'pink', 'orange', 'green', 'graphite'];
  document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.accent = accents.indexOf(a) > -1 ? a : 'blue';
})();
