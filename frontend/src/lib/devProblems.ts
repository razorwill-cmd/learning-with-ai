import type { ClientErrorEntry, ClientNetworkEntry } from './clientTelemetry';

// What Dev Mode makes of the recorded requests and errors. Apart from the recording, so it can be tested alone.

export const SLOW_MS = 1000;

// Checks the app makes by itself, every few seconds.
export const POLLING_PATHS = new Set([
  '/api/notifications',
  '/api/jobs',
  '/api/inbox/unread',
  '/api/help/unread',
  '/api/admin/debug/logs',
  '/api/admin/debug/diagnostics',
  '/api/admin/debug/stream',
  '/api/admin/updates/progress',
]);
export const isBackground = (path: string) => POLLING_PATHS.has(path.split('?')[0]);

// A query can hold what someone typed, or a secret: only numbers and true/false stay.
export const cleanPath = (path: string): string => {
  const [base, query] = path.split('#')[0].split('?');
  if (!query) return base;
  return `${base}?${query.split('&').map(p => { const [k, v = ''] = p.split('='); return `${k}=${/^(\d{1,12}|true|false)$/.test(v) ? v : '…'}`; }).join('&')}`;
};
// The same address for every course, lesson or person.
export const pathShape = (path: string): string =>
  path.split('?')[0].split('/').map(s => (s.length >= 20 || (s.length >= 8 && /\d/.test(s)) ? ':id' : s)).join('/');

export const isFailed = (r: ClientNetworkEntry) => !r.ok && !r.cancelled;
export const isSlow = (r: ClientNetworkEntry) => r.ok && r.durationMs >= SLOW_MS;

export interface Problem {
  key: string;
  kind: 'failed' | 'error' | 'slow';
  title: string;
  message: string;
  count: number;
  ts: number; // the latest
  request?: ClientNetworkEntry; // the latest
  error?: ClientErrorEntry;
}

// Repeats are one problem, newest first. Both lists arrive newest first.
export const findProblems = (network: ClientNetworkEntry[], errors: ClientErrorEntry[]): Problem[] => {
  const found = new Map<string, Problem>();
  const add = (p: Omit<Problem, 'count'>) => {
    const seen = found.get(p.key);
    if (seen) seen.count++; else found.set(p.key, { ...p, count: 1 });
  };
  for (const r of network) {
    const shape = `${r.method} ${pathShape(r.path)}`;
    if (isFailed(r)) add({ key: `failed ${shape} ${r.status}`, kind: 'failed', title: shape, message: r.error || (r.status ? `Error ${r.status}` : 'No answer from the server'), ts: r.ts, request: r });
    else if (isSlow(r)) add({ key: `slow ${shape}`, kind: 'slow', title: shape, message: `Took ${(r.durationMs / 1000).toFixed(1)} s`, ts: r.ts, request: r });
  }
  for (const e of errors) add({ key: `error ${e.message}`, kind: 'error', title: e.message, message: `On ${pathShape(e.route)}`, ts: e.ts, error: e });
  return [...found.values()].sort((a, b) => b.ts - a.ts);
};

export const countProblems = (network: ClientNetworkEntry[], errors: ClientErrorEntry[]) => network.filter(isFailed).length + errors.length;

const noEmail = (text: string) => text.replace(/[^\s@"'<>(),;:]+@[^\s@"'<>(),;:]+\.[^\s@"'<>(),;:]+/g, '[email]');

// A summary to paste into a bug report: no email addresses, no IDs in paths.
export const writeReport = (problems: Problem[], about: { page: string; browser: string; screen: string; at: Date }): string => {
  const lines = problems.slice(0, 15).flatMap(p => {
    const times = p.count > 1 ? ` (×${p.count})` : '';
    const when = new Date(p.ts).toISOString().slice(11, 19);
    const head = { failed: `Failed: ${p.title} → ${p.request?.status || 'no answer'}`, slow: `Slow: ${p.title}`, error: `Browser error: ${p.title}` }[p.kind];
    return [
      `- ${head}${times}`,
      `  ${p.message}`,
      `  ${when} UTC${p.request?.requestId ? `, request ${p.request.requestId}` : ''}${p.request ? `, on ${pathShape(p.request.route)}` : ''}`,
      ...(p.error?.stack?.split('\n').slice(0, 5).map(l => `    ${l.trim()}`) ?? []),
    ];
  });
  return noEmail([
    '## Learning with AI: problem report',
    `- Page: ${pathShape(about.page)}`,
    `- Time: ${about.at.toISOString()}`,
    `- Browser: ${about.browser}`,
    `- Screen: ${about.screen}`,
    '',
    '### Problems, newest first',
    ...(lines.length ? lines : ['None recorded.']),
    ...(problems.length > 15 ? [`…and ${problems.length - 15} more`] : []),
  ].join('\n'));
};
