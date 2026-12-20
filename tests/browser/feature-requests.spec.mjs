import { test, expect } from '@playwright/test';

const board = '/forum/static-request-post';
const endpoint = '/api/forum/posts/static-request-post/comments';
const login = async (context, email, password) => {
  const res = await context.request.post('/api/auth/login', { data: { email, password } });
  expect(res.ok()).toBeTruthy();
  const { token } = await res.json();
  await context.addInitScript(t => localStorage.setItem('authToken', t), token);
};
const choose = async (page, name, option) => {
  await page.getByRole('combobox', { name, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

test('learners request, vote and discuss, admins publish decisions', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(55_000);
  const errors = [];
  const env = process.env;
  const admin = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  try {
    page.on('pageerror', e => errors.push(e.message));
    await login(page.context(), env.LWA_LEARNER_EMAIL, env.LWA_LEARNER_PASSWORD);
    await login(admin, env.LWA_ADMIN_EMAIL, env.LWA_ADMIN_PASSWORD);
    const example = { desktop: 'a bookstore database', laptop: 'customer orders', phone: 'real examples' };
    const name = 'Practice SQL joins with ' + (example[info.project.name] || info.project.name);
    const card = page.getByRole('article').filter({ hasText: name });
    await page.goto(board);
    await expect(page.getByRole('heading', { name: 'Request Additional AI Modules & Features' })).toBeVisible();
    await page.getByRole('button', { name: 'New request' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Post request' })).toBeDisabled();
    await dialog.getByLabel('Title', { exact: true }).fill(name);
    await dialog.getByLabel('Details', { exact: true }).fill('Add a **guided lab** with two related tables.');
    await dialog.getByRole('button', { name: 'Preview' }).click();
    await expect(dialog.locator('strong')).toHaveText('guided lab');
    const created = page.waitForResponse(r => r.url().endsWith(endpoint) && r.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Post request' }).click();
    const { id } = await (await created).json();
    expect(id).toBeTruthy();
    await expect(card).toContainText('Open');
    await expect(card).toContainText('AI module');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await card.getByRole('button', { name: 'Copy link' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(baseURL + board + '#' + id);
    await expect(card.getByRole('button', { name: 'Update status' })).toHaveCount(0);
    const adminUrl = '/api/admin/feature-requests/' + id;
    expect((await page.request.put(adminUrl, { data: { status: 'released', response: 'Forged' } })).status()).toBe(403);
    expect((await admin.request.put(adminUrl, { data: { status: 'invalid', response: '' } })).status()).toBe(400);
    const up = card.getByRole('button', { name: 'Upvote' });
    await Promise.all([page.waitForResponse(r => r.url().endsWith('/vote/forumComments/' + id)), up.click()]);
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    await card.getByRole('button', { name: 'Reply', exact: true }).click();
    await card.getByLabel('Reply to request').fill('Include an example with missing values.');
    const posted = page.waitForResponse(r => r.url().endsWith(endpoint) && r.request().method() === 'POST');
    await card.getByRole('button', { name: 'Post reply' }).click();
    const reply = await (await posted).json();
    await expect(card).toContainText('Include an example');
    expect((await admin.request.put('/api/admin/feature-requests/' + reply.id, { data: { status: 'planned', response: '' } })).status()).toBe(404);
    expect((await page.request.post(endpoint, { data: { content: 'Nested', requestInfo: { parentId: reply.id } } })).status()).toBe(404);
    const forced = await page.request.post(endpoint, { data: {
      content: 'Allow larger labels on diagrams.', requestInfo: { kind: 'improvement', title: 'Larger labels', response: 'Forged', status: 'released' },
    } });
    expect((await forced.json()).requestInfo).toEqual({ kind: 'improvement', title: 'Larger labels', status: 'open' });
    const staff = await admin.newPage();
    staff.on('pageerror', e => errors.push(e.message));
    await staff.goto(board + '#' + id);
    const staffCard = staff.getByRole('article').filter({ hasText: name });
    await expect(staffCard).toBeInViewport();
    await staffCard.getByRole('button', { name: 'Update status' }).click();
    await choose(staff, 'Request status', 'Planned');
    await staffCard.getByLabel('Public admin update').fill('We will include a practice database.');
    await staffCard.getByRole('button', { name: 'Save update' }).click();
    await expect(staffCard).toContainText('Admin update');
    await page.reload();
    await expect(card).toContainText('Planned');
    await expect(card).toContainText('We will include a practice database.');
    await expect(card.getByRole('button', { name: '1 reply' })).toBeVisible();
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'New request' }).click();
    await dialog.getByLabel('Title', { exact: true }).fill(name);
    await expect(dialog.getByText('Similar requests')).toBeVisible();
    await dialog.getByRole('button', { name }).click();
    await expect(card).toBeInViewport();
    await choose(page, 'Filter by status', 'Planned');
    await choose(page, 'Filter by type', 'AI module');
    await page.getByRole('button', { name: 'My requests' }).click();
    const search = page.getByRole('searchbox', { name: 'Search requests' });
    await search.fill('database ' + name);
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(card).toBeVisible();
    await search.fill('zooxyz-no-match');
    await expect(page.getByText('No requests match your filters.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(card).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open Help desk' })).toHaveAttribute('href', '/help-desk');
    await page.evaluate(width => {
      document.documentElement.dataset.theme = width > 1500 ? 'dark' : width < 800 ? 'mixed' : 'light';
      document.documentElement.dataset.accent = width > 1500 ? 'teal' : width < 800 ? 'purple' : 'blue';
      document.querySelector('.page').scrollTop = 0;
    }, page.viewportSize().width);
    expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('board.png') });
    await page.route('**' + endpoint, route => route.abort());
    await page.reload();
    await expect(page.getByText('Couldn’t load the latest requests.')).toBeVisible();
    await page.unroute('**' + endpoint);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(card).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await admin.close();
  }
});
