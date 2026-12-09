import { expect, test } from '@playwright/test';

// Lesson code boxes run Python (Pyodide, downloaded from jsDelivr) and JavaScript in a worker.
test('lesson code runs in the browser', async ({ page, request }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const reg = await request.post('/api/auth/register', { data: { name: 'Sam', email: `smoketest-pw-run-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  const { token, user } = await reg.json();
  const headers = { Authorization: `Bearer ${token}` };
  const contentParts = [
    { type: 'code', language: 'python', content: 'import numpy as np\nprint(np.arange(3) * 2)' },
    { type: 'code', language: 'javascript', content: 'console.log("sum", [1, 2, 3].reduce((s, n) => s + n, 0));' },
    { type: 'code', language: 'bash', content: 'ls' },
  ];
  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [{ topic: 'x', title: 'Code', autoWrite: false, modules: [{ title: 'M', lessons: [{ title: 'L', concepts: ['A'], contentParts }] }] }] } });
  const plan = (await (await request.get(`/api/users/${user.id}/plans`, { headers })).json())[0];
  await page.addInitScript(t => { try { localStorage.setItem('authToken', t); } catch {} }, token);
  await page.goto(`/plans/${plan.id}/lessons/${plan.modules[0].lessons[0].id}`);
  const run = page.getByRole('button', { name: 'Run', exact: true });
  await expect(run).toHaveCount(2); // not for bash
  const output = page.locator('[data-slot=code-block-footer][aria-live=polite]');
  await run.nth(0).click();
  await expect(output.nth(0)).toContainText('[0 2 4]', { timeout: 90_000 });
  await run.nth(1).click();
  await expect(output.nth(1)).toContainText('sum 6');
  expect(errors).toEqual([]);
});
