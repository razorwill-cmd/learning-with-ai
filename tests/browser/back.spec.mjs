import { expect, test } from '@playwright/test';

// Back goes to a fixed place, whatever page was open before: Home, or the Inbox list from a conversation.
test('back goes home, not to the page opened before', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-back-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  await page.addInitScript(t => localStorage.setItem('authToken', t), (await res.json()).token);
  for (const path of ['/analytics', '/planner', '/knowledge-map', '/notes', '/projects', '/podcasts', '/settings', '/profile', '/review', '/weak-spots']) {
    await page.goto('/inbox');
    await page.goto(path);
    await page.getByRole('button', { name: 'Back', exact: true }).first().click();
    await expect(page, path).toHaveURL(/\/$/);
  }
  expect(errors).toEqual([]);
});
