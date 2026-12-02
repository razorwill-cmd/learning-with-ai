// Runs lesson code in a background worker: Python with Pyodide, or JavaScript.
// One worker per language is kept for the whole visit, so Python loads only once.
// A run that takes too long, or one the learner stops, ends by replacing its worker.

export type RunLanguage = 'python' | 'javascript';
export interface RunEvent { status?: 'loading' | 'running'; out?: string; err?: string; image?: string; done?: boolean }

const LANGS: Record<string, RunLanguage> = { python: 'python', py: 'python', python3: 'python', javascript: 'javascript', js: 'javascript', node: 'javascript' };
export const runnableLanguage = (lang?: string): RunLanguage | null => LANGS[(lang || '').trim().toLowerCase()] ?? null;

const LIMIT_MS = 60_000; // first Python run also downloads it, so allow a minute
const workers: Partial<Record<RunLanguage, Worker>> = {};
const active: Partial<Record<RunLanguage, () => void>> = {};
const worker = (lang: RunLanguage) => (workers[lang] ??= new Worker(`/runner/${lang}.js`));
const reset = (lang: RunLanguage) => { workers[lang]?.terminate(); delete workers[lang]; };

let nextId = 1;
export const runCode = (lang: RunLanguage, code: string, onEvent: (e: RunEvent) => void): (() => void) => {
  // Only one run per language worker at a time, so outputs never mix across blocks.
  active[lang]?.();
  const id = nextId++;
  const w = worker(lang);
  let finished = false;
  const finish = (last?: RunEvent) => {
    if (finished) return;
    finished = true;
    if (active[lang] === cancel) delete active[lang];
    w.removeEventListener('message', listen);
    w.removeEventListener('error', onError);
    clearTimeout(timer);
    if (last) onEvent(last);
  };
  const listen = ({ data }: MessageEvent) => {
    if (data?.id !== id) return;
    const { id: _id, ...event } = data; void _id;
    if (event.done) finish(event); else onEvent(event);
  };
  const onError = () => { reset(lang); finish({ err: 'The code runner stopped unexpectedly.\n', done: true }); };
  const cancel = () => { if (!finished) { reset(lang); finish({ err: 'Stopped.\n', done: true }); } };
  active[lang] = cancel;
  const timer = setTimeout(() => { reset(lang); finish({ err: `Stopped after ${LIMIT_MS / 1000} seconds. Does the code loop forever?\n`, done: true }); }, LIMIT_MS);
  w.addEventListener('message', listen);
  w.addEventListener('error', onError);
  w.postMessage({ id, code });
  return cancel;
};
