import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPath, countProblems, findProblems, pathShape, writeReport } from '../src/lib/devProblems.ts';

const req = (o: object) => ({ id: 1, ts: 1000, method: 'GET', path: '/api/plans', route: '/', status: 200, durationMs: 20, ok: true, ...o });
const err = (o: object) => ({ id: 1, ts: 1000, kind: 'error' as const, message: 'x is undefined', route: '/planner', ...o });

test('what someone typed is not kept, nor are secrets', () => {
  assert.equal(cleanPath('/api/search?q=my+diary&limit=20&all=true&token=abc#x'), '/api/search?q=…&limit=20&all=true&token=…');
  assert.equal(cleanPath('/api/plans'), '/api/plans');
});

test('a path has one shape for every course', () => {
  assert.equal(pathShape('/api/plans/plan-17654321-ab/lessons/3f2c9d10-aaaa-bbbb-cccc-1234567890ab/complete?x=1'), '/api/plans/:id/lessons/:id/complete');
  assert.equal(pathShape('/api/admin/features'), '/api/admin/features');
});

test('repeats are one problem, newest first; cancelled requests are none', () => {
  const network = [
    req({ ts: 900, ok: false, status: 500, path: '/api/plans/plan-17654321-ab', error: 'newest' }),
    req({ ts: 800, ok: false, status: 500, path: '/api/plans/plan-99954321-cd', error: 'older' }),
    req({ ts: 700, ok: false, status: 404, path: '/api/plans/plan-99954321-cd' }),
    req({ ts: 600, durationMs: 2500 }),
    req({ ts: 500, ok: false, status: 0, cancelled: true }),
    req({ ts: 400 }),
  ];
  const errors = [err({ ts: 950 }), err({ ts: 100 })];
  const found = findProblems(network, errors);
  assert.deepEqual(found.map(p => [p.kind, p.count, p.message]), [['error', 2, 'On /planner'], ['failed', 2, 'newest'], ['failed', 1, 'Error 404'], ['slow', 1, 'Took 2.5 s']]);
  assert.equal(countProblems(network, errors), 5); // slow ones don't count
});

test('the report has the reason and the request, but no email address or course ID', () => {
  const report = writeReport(findProblems(
    [req({ ok: false, status: 409, path: '/api/plans/plan-17654321-ab', requestId: 'req-1a2b3c4d', error: 'robin.b+x@example.com already has this' })],
    [err({ stack: 'TypeError: x\n  at a (index.js:1)\n  at b' })],
  ), { page: '/plans/plan-17654321-ab', browser: 'Test', screen: '10×10', at: new Date(0) });
  assert.match(report, /Failed: GET \/api\/plans\/:id → 409\n {2}\[email\] already has this\n.*request req-1a2b3c4d/);
  assert.match(report, /at a \(index\.js:1\)/);
  assert.doesNotMatch(report, /example\.com|17654321/);
});
