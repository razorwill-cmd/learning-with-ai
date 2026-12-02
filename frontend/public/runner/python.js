// Runs lesson Python in the browser with Pyodide, inside this worker, away from the page.
// The page sends { id, code } and gets back output lines, pictures, and a final done message.
/* global importScripts, loadPyodide */
const INDEX = 'https://cdn.jsdelivr.net/pyodide/v314.0.7/full/';
importScripts(INDEX + 'pyodide.js');

let ready = null;
const start = () => (ready ??= (async () => {
  try {
    const py = await loadPyodide({ indexURL: INDEX });
    py.setStdin({ error: true }); // input() cannot wait for typing here
    await py.runPythonAsync("import os\nos.environ['MPLBACKEND'] = 'AGG'");
    return py;
  } catch (e) {
    ready = null;
    throw e;
  }
})());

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

// Only the lines about the learner's own code, not Pyodide's internals.
const tidy = (msg) => {
  const lines = String(msg).split('\n');
  const at = lines.findIndex((l) => l.includes('File "<exec>"'));
  return (at > 0 ? ['Traceback (most recent call last):', ...lines.slice(at)] : lines).join('\n').trim();
};

self.onmessage = async ({ data }) => {
  const { id, code } = data;
  const send = (m) => self.postMessage({ id, ...m });
  try {
    send({ status: 'loading' });
    const py = await start();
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
};
