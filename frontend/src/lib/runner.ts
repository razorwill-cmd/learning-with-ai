// Runs lesson code inside a sandboxed <iframe sandbox="allow-scripts"> (opaque null origin:
// no access to app cookies, localStorage, indexedDB, caches, or same-origin APIs).
// One sandbox iframe per language is kept for the visit, so Python loads only once.
// A run that takes too long, or one the learner stops, ends by replacing its iframe.

export type RunLanguage = 'python' | 'javascript';
export interface RunEvent { status?: 'loading' | 'running'; out?: string; err?: string; image?: string; done?: boolean }

const LANGS: Record<string, RunLanguage> = { python: 'python', py: 'python', python3: 'python', javascript: 'javascript', js: 'javascript', node: 'javascript' };
export const runnableLanguage = (lang?: string): RunLanguage | null => LANGS[(lang || '').trim().toLowerCase()] ?? null;

const LIMIT_MS = 60_000; // first Python run also downloads it, so allow a minute
interface Box { frame: HTMLIFrameElement; ready: Promise<void> }
const boxes: Partial<Record<RunLanguage, Box>> = {};
const active: Partial<Record<RunLanguage, () => void>> = {};

const getBox = (lang: RunLanguage): Box => {
  if (boxes[lang]) return boxes[lang]!;
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.display = 'none';
  const ready = new Promise<void>((resolve, reject) => {
    const onReady = (e: MessageEvent) => {
      if (e.source === frame.contentWindow && e.data?.ready) {
        clearTimeout(readyTimer);
        window.removeEventListener('message', onReady);
        resolve();
      }
    };
    const readyTimer = setTimeout(() => {
      window.removeEventListener('message', onReady);
      reject(new Error('Code sandbox failed to initialize. Try refreshing the page.'));
    }, 12_000);
    window.addEventListener('message', onReady);
  });
  frame.src = `/runner/sandbox.html?lang=${lang}&v=3`;
  document.body.appendChild(frame);
  const box: Box = { frame, ready };
  boxes[lang] = box;
  return box;
};

const reset = (lang: RunLanguage) => {
  const box = boxes[lang];
  if (box) { box.frame.remove(); delete boxes[lang]; }
};

let nextId = 1;
export const runCode = (lang: RunLanguage, code: string, onEvent: (e: RunEvent) => void): (() => void) => {
  // Only one run per language sandbox at a time, so outputs never mix across blocks.
  active[lang]?.();
  const id = nextId++;
  const box = getBox(lang);
  let finished = false;
  const finish = (last?: RunEvent) => {
    if (finished) return;
    finished = true;
    if (active[lang] === cancel) delete active[lang];
    window.removeEventListener('message', listen);
    clearTimeout(timer);
    if (last) onEvent(last);
  };
  const listen = (e: MessageEvent) => {
    if (e.source !== box.frame.contentWindow || e.data?.id !== id) return;
    const { id: _id, ...event } = e.data; void _id;
    if (event.done) finish(event); else onEvent(event);
  };
  const cancel = () => { if (!finished) { reset(lang); finish({ err: 'Stopped.\n', done: true }); } };
  active[lang] = cancel;
  const timer = setTimeout(() => { reset(lang); finish({ err: `Stopped after ${LIMIT_MS / 1000} seconds. Does the code loop forever?\n`, done: true }); }, LIMIT_MS);
  window.addEventListener('message', listen);
  box.ready
    .then(() => {
      if (!finished) box.frame.contentWindow?.postMessage({ id, code }, '*');
    })
    .catch((err: Error) => {
      reset(lang);
      finish({ err: (err?.message || 'Code runner could not start.') + '\n', done: true });
    });
  return cancel;
};
