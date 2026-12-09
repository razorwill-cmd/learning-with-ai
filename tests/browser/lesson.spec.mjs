import { expect, test } from '@playwright/test';

// A long lesson: nothing cut off or hidden under the lesson bar, no sideways scroll, no page errors.
test('a long lesson fits the screen', async ({ page, request }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const reg = await request.post('/api/auth/register', { data: { name: 'Sam', email: `smoketest-pw-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { token, user } = await reg.json();
  const headers = { Authorization: `Bearer ${token}` };
  const sources = Array.from({ length: 8 }, (_, i) => ({ title: `A fairly long page title number ${i + 1}`, url: `https://example.com/${i}` }));
  const contentParts = Array.from({ length: 12 }, (_, i) => ({ type: 'explanation', header: `Step ${i + 1}: Evaluate the model`, content: 'Text about the step. '.repeat(25), sources: [1, 3] }));
  const lessons = Array.from({ length: 8 }, (_, i) => ({ title: `Lesson ${i + 1}`, concepts: ['Collect data', 'Train and evaluate', 'Limits of models'], contentParts, sources }));
  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [{ topic: 'AI', title: 'Training Models', autoWrite: false, modules: [{ title: 'Big Picture', lessons }] }] } });
  const [plan] = await (await request.get(`/api/users/${user.id}/plans`, { headers })).json();
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  await page.goto(`/plans/${plan.id}/lessons/${plan.modules[0].lessons[0].id}`);
  await expect(page.getByRole('heading', { name: 'Lesson 1', exact: true })).toBeVisible();
  const { width, height } = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const finish = page.getByRole('button', { name: 'Finish and continue' });
  await expect(finish).toBeInViewport(); // pinned to the bottom at every size
  if (width >= 1024) {
    const toc = await page.getByRole('navigation', { name: 'On this page' }).boundingBox();
    expect(toc.y + toc.height).toBeLessThanOrEqual(height);
  }
  const last = page.getByRole('region', { name: 'Sources' }).getByRole('link').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  // ...and not hidden under the pinned lesson bar.
  expect(await last.evaluate(a => { const r = a.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return a === top || a.contains(top); })).toBe(true);
  // A bookmarked lesson is also an entry point. Returning home should resume it even when earlier lessons are unfinished.
  const later = plan.modules[0].lessons[3];
  const laterPath = `/plans/${plan.id}/lessons/${later.id}`;
  await page.goto(laterPath);
  await expect(page.getByRole('heading', { name: later.title, exact: true })).toBeVisible();
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Current plan' });
  await expect(card.getByText(later.title, { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Continue learning' }).click();
  await expect(page).toHaveURL(new RegExp(laterPath + '$'));
  expect(errors).toEqual([]);
});
