// Runs lesson JavaScript inside this worker, away from the page (no page, cookies or sign-in here).
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const show = (v) => {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v, null, 2) ?? String(v); } catch { return String(v); }
};

self.onmessage = async ({ data }) => {
  const { id, code } = data;
  const send = (m) => self.postMessage({ id, ...m });
  const line = (kind) => (...args) => send({ [kind]: args.map(show).join(' ') + '\n' });
  self.console = { ...console, log: line('out'), info: line('out'), table: line('out'), warn: line('err'), error: line('err') };
  send({ status: 'running' });
  try {
    await new AsyncFunction(code)();
  } catch (e) {
    send({ err: (e && e.name ? `${e.name}: ${e.message}` : String(e)) + '\n' });
  }
  send({ done: true });
};
