import { expect, test } from '@playwright/test';

// Dev Mode: what went wrong and why, for admins only. Signs in as the admin and learner tests/browser/run.sh made.
test.use({ serviceWorkers: 'block' }); // so answers can be swapped below

const signIn = async (page, request, who) => {
  const env = process.env;
  expect(env.LWA_ADMIN_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const res = await request.post('/api/auth/login', { data: { email: env[`LWA_${who}_EMAIL`], password: env[`LWA_${who}_PASSWORD`] } });
  expect(res.ok(), 'sign-in').toBeTruthy();
  const { token } = await res.json();
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  return { Authorization: `Bearer ${token}` };
};
const call = (page, method, path, body) => page.evaluate(([m, p, b]) =>
  fetch(p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` }, body: b && JSON.stringify(b) }).then(r => r.status), [method, path, body]);

test('dev mode finds problems, explains them, and outlives a crash', async ({ page, request, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const headers = await signIn(page, request, 'ADMIN');
  expect((await request.put('/api/admin/features', { headers, data: { devMode: true } })).ok()).toBe(true);
  const button = page.getByTitle(/^Dev Mode: click to open/);
  const panel = page.getByRole('region', { name: 'Dev Mode' });
  const count = button.locator('[data-count]');
  const { width, height } = page.viewportSize();
  const inside = async l => { const b = await l.boundingBox(); expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, JSON.stringify(b)).toBe(true); return b; };
  try {
    await page.goto('/notes');
    await expect(button).toBeVisible();
    let b = await inside(button);
    expect(Math.round(width - b.x - b.width)).toBe(12);
    expect(Math.round(height - b.y - b.height)).toBe(12);
    await page.waitForLoadState('networkidle');
    await button.click();
    await panel.getByRole('button', { name: 'Clear the lists' }).click();
    await expect(panel.getByText(/^No problems recorded/)).toBeVisible();

    // A failed request: counted, grouped, and explained in the words the app was given.
    for (let i = 0; i < 2; i++) expect(await call(page, 'PUT', '/api/planner/time', { week: [1] })).toBe(400);
    await expect(count).toHaveText(/^2/);
    const failed = panel.getByRole('button', { name: /PUT \/api\/planner\/time/ });
    await expect(failed).toContainText('×2');
    await failed.click();
    await expect(panel.locator('[data-details]')).toContainText('Choose between 0 and 240 minutes for each day.');
    await expect(panel.locator('[data-details]')).toContainText(/server .*, network /);

    // What the server wrote while answering is found by the request.
    expect(await call(page, 'POST', '/api/admin/debug/test', { level: 'error', message: 'the cupboard is bare' })).toBe(201);
    await panel.getByRole('button', { name: 'Requests', exact: true }).click();
    await panel.getByLabel('Search requests').fill('debug/test');
    await panel.getByRole('button', { name: /debug\/test/ }).click();
    await expect(panel.getByLabel('Server log')).toContainText('the cupboard is bare');
    await inside(panel);
    await page.screenshot({ path: info.outputPath('request.png') });

    // Background checks stay out of the way, and what is typed is not recorded.
    await panel.getByLabel('Search requests').fill('');
    await call(page, 'GET', '/api/notifications');
    await call(page, 'GET', '/api/planner?q=secretword');
    await expect(panel.getByRole('button', { name: /\/planner\?q=…/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: /\/notifications/ })).toHaveCount(0);
    await panel.getByLabel('Background').check();
    await expect(panel.getByRole('button', { name: /\/notifications/ }).first()).toBeVisible();
    await panel.getByRole('button', { name: 'Slow', exact: true }).click();

    // The shortcut, and a reload keeps the list.
    await page.keyboard.press('Control+Shift+D');
    await expect(panel).toHaveCount(0);
    await page.reload();
    await expect(count).toHaveText(/^2/);

    // A page that breaks says so. The menu and the button stay, and the crash is on the list.
    await page.route('**/api/planner', r => r.fulfill({ json: { today: '2026-12-17' } }));
    await page.goto('/planner');
    await expect(page.getByRole('heading', { name: 'This page stopped working' })).toBeVisible();
    await page.keyboard.press('Control+Shift+D');
    await expect(panel.getByText(/^TypeError/).first()).toBeVisible();
    await inside(panel);
    await page.screenshot({ path: info.outputPath('crash.png') });
    await panel.getByRole('button', { name: 'Copy report' }).click();
    const report = await page.evaluate(() => navigator.clipboard.readText());
    expect(report).toContain('Choose between 0 and 240 minutes');
    expect(report).toContain('Browser error: TypeError');
    expect(report).not.toContain(process.env.LWA_ADMIN_EMAIL);
    await panel.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('link', { name: 'Home', exact: true }).last().click();
    await expect(page.getByRole('heading', { name: 'This page stopped working' })).toHaveCount(0);

    // Dragged past the top left corner: it stops at the edge, the drag doesn't open the panel, and it stays there.
    b = await button.boundingBox();
    await page.mouse.move(b.x + 20, b.y + 10);
    await page.mouse.down();
    await page.mouse.move(width / 2, height / 2, { steps: 4 });
    await page.mouse.move(-50, -50, { steps: 4 });
    await page.mouse.up();
    await expect(panel).toHaveCount(0);
    await page.reload();
    await expect(button).toBeVisible();
    b = await inside(button);
    expect(b.x).toBeLessThan(90);
    expect(Math.round(b.y)).toBe(12);
    await button.click();
    await inside(panel);
    await page.evaluate(() => localStorage.removeItem('devHudSpot'));
  } finally {
    await request.put('/api/admin/features', { headers, data: { devMode: false } });
  }
});

test('a learner does not see it', async ({ page, request }) => {
  const admin = await request.post('/api/auth/login', { data: { email: process.env.LWA_ADMIN_EMAIL, password: process.env.LWA_ADMIN_PASSWORD } });
  const headers = { Authorization: `Bearer ${(await admin.json()).token}` };
  await request.put('/api/admin/features', { headers, data: { devMode: true } });
  try {
    const mine = await signIn(page, request, 'LEARNER');
    expect((await (await request.get('/api/features', { headers: mine })).json()).devMode).toBe(false);
    await page.goto('/notes');
    await page.waitForLoadState('networkidle');
    await expect(page.getByTitle(/^Dev Mode: click to open/)).toHaveCount(0);
  } finally {
    await request.put('/api/admin/features', { headers, data: { devMode: false } });
  }
});
