// Runs lesson JavaScript or Python inside a sandboxed <iframe sandbox="allow-scripts">
// (opaque null origin: no access to app cookies, localStorage, indexedDB, caches, or /api).
const lang = new URLSearchParams(location.search).get('lang');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const parentWin = window.parent;
const baseConsole = window.console;

const show = (v) => {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v, null, 2) ?? String(v); } catch { return String(v); }
};

const PY_INDEXES = [
  'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/',
  'https://cdn.jsdelivr.net/pyodide/v314.0.7/full/',
];
const FIGURES = `
import sys, io, base64
_out = []
if 'matplotlib.pyplot' in sys.modules:
    import matplotlib.pyplot as _plt
    for _n in _plt.get_fignums():
        _b = io.BytesIO()
        _plt.figure(_n).savefig(_b, format='png', dpi=110, bbox_inches='tight')
        _out.append(base64.b64encode(_b.getvalue()).decode())
    _plt.close('all')
_out
`;

const tidy = (msg) => {
  const lines = String(msg).split('\n');
  const at = lines.findIndex((l) => l.includes('File "<exec>"'));
  return (at > 0 ? ['Traceback (most recent call last):', ...lines.slice(at)] : lines).join('\n').trim();
};

let pyReady = null;
const loadScript = (src) => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src;
  s.onload = () => resolve();
  s.onerror = () => reject(new Error('Could not download Python runtime.'));
  document.head.appendChild(s);
});

const startPython = () => (pyReady ??= (async () => {
  let lastErr = null;
  for (const idxUrl of PY_INDEXES) {
    try {
      if (typeof window.loadPyodide !== 'function') await loadScript(idxUrl + 'pyodide.js');
      const py = await window.loadPyodide({ indexURL: idxUrl });
      py.setStdin({ error: true });
      await py.runPythonAsync("import os\nos.environ['MPLBACKEND'] = 'AGG'");
      return py;
    } catch (e) {
      lastErr = e;
    }
  }
  pyReady = null;
  throw lastErr || new Error('Could not download Python runtime.');
})());

window.addEventListener('message', async (event) => {
  if (event.source !== parentWin || !event.data || typeof event.data.code !== 'string') return;
  const { id, code } = event.data;
  const send = (m) => parentWin.postMessage({ id, ...m }, '*');

  if (lang === 'javascript') {
    const line = (kind) => (...args) => send({ [kind]: args.map(show).join(' ') + '\n' });
    const runConsole = { ...baseConsole, log: line('out'), info: line('out'), table: line('out'), warn: line('err'), error: line('err') };
    send({ status: 'running' });
    try {
      await new AsyncFunction('console', code)(runConsole);
    } catch (e) {
      send({ err: (e && e.name ? `${e.name}: ${e.message}` : String(e)) + '\n' });
    }
    send({ done: true });
    return;
  }

  if (lang === 'python') {
    try {
      send({ status: 'loading' });
      const py = await startPython();
      py.setStdout({ batched: (t) => send({ out: t + '\n' }) });
      py.setStderr({ batched: (t) => send({ err: t + '\n' }) });
      await py.loadPackagesFromImports(code, { messageCallback: () => {}, errorCallback: (t) => send({ err: t }) });
      send({ status: 'running' });
      const scope = py.globals.get('dict')();
      try {
        await py.runPythonAsync(code, { globals: scope });
      } catch (e) {
        send({ err: (/EOFError/.test(e.message) ? 'input() is not available here. Put the value in the code instead, for example name = "Sam".' : tidy(e.message)) + '\n' });
      }
      const figProxy = await py.runPythonAsync(FIGURES, { globals: scope });
      try {
        for (const f of figProxy.toJs()) send({ image: f });
      } finally {
        figProxy?.destroy?.();
        scope.destroy();
      }
      send({ done: true });
    } catch (e) {
      send({ err: 'Python could not start: ' + (e && e.message ? e.message : e), done: true });
    }
  }
});

parentWin.postMessage({ ready: true, lang }, '*');
