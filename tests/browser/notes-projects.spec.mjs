import { expect, test } from '@playwright/test';

// Notes and Projects lead with the notebook and the work, not with rows of numbers.
test('notes and projects start with the work', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-np-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  await page.addInitScript(t => localStorage.setItem('authToken', t), (await res.json()).token);
  const sideways = () => page.locator('.page').evaluate(e => {
    const right = e.getBoundingClientRect().right;
    return [...e.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > right + 1).map(x => x.textContent.slice(0, 40));
  });

  await page.goto('/notes');
  await expect(page.getByText('Your notes, in Markdown, and the passages you highlight in lessons.')).toBeVisible();
  await expect(page.getByText('Words written')).toHaveCount(0);
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(page.getByRole('textbox').first()).toBeVisible();
  expect(await sideways()).toEqual([]);
  await page.getByRole('tab', { name: /Highlights/ }).click();
  await expect(page.getByText('Courses marked')).toHaveCount(0);

  await page.goto('/projects');
  await expect(page.getByText('A hands-on project for each module, with feedback on what you hand in.')).toBeVisible();
  await expect(page.getByText('Total projects')).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveCount(0); // filters only past 6 projects
  await expect(page.getByText(/choose Project: you get a brief to build/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Your portfolio' })).toBeVisible();
  expect(await sideways()).toEqual([]);
  expect(errors).toEqual([]);
});

// Forum, Podcasts, Inbox and Settings: plain headings, no rows of number boxes, nothing wider than the screen.
test('forum, podcasts, inbox and settings fit and say plainly what they are', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-plain-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  await page.addInitScript(t => localStorage.setItem('authToken', t), (await res.json()).token);
  const sideways = () => page.evaluate(() => [...document.querySelectorAll('main *')]
    .filter(x => { const r = x.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).map(x => x.textContent.slice(0, 40)));
  for (const [path, heading, gone] of [['/forum', 'Forum', 'Community votes'], ['/podcasts', 'Podcasts', 'Listening time'], ['/inbox', 'Inbox', null], ['/settings', 'Settings', null]]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
    if (gone) await expect(page.getByText(gone)).toHaveCount(0);
    expect(await sideways(), path).toEqual([]);
    await page.screenshot({ path: info.outputPath(`${path.slice(1)}.png`) });
  }
  expect(errors).toEqual([]);
});
