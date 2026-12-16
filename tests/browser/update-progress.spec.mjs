import { expect, test } from '@playwright/test';

// "Update now" opens a window that follows the update, through the restart, and refreshes the page at the end. When it
// fails, the window says how to fix it. The updater's answers are made up here: nothing is ever updated.
const open = async ({ browser, playwright, baseURL }) => {
  const env = process.env;
  expect(env.LWA_ADMIN_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const api = await playwright.request.newContext({ baseURL });
  const res = await api.post('/api/auth/login', { data: { email: env.LWA_ADMIN_EMAIL, password: env.LWA_ADMIN_PASSWORD } });
  expect(res.ok(), 'sign-in').toBeTruthy();
  const { token } = await res.json();
  await api.dispose();
  const view = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await view.addInitScript(t => localStorage.setItem('authToken', t), token);
  const page = await view.newPage();
  const fake = { progress: { state: 'idle', step: 0, steps: [], lines: [], message: '' }, down: false, apply: { status: 200, json: { ok: true, message: 'ok' } }, applied: 0, loads: 0 };
  page.on('load', () => { fake.loads += 1; });
  await page.route('**/api/admin/updates', r => r.fulfill({ json: {
    repo: 'x/y', currentCommit: 'aaaaaaa', latestCommit: 'bbbbbbb', latestMessage: 'A change', latestDate: '2026-12-15T00:00:00Z', latestRelease: null,
    updateAvailable: true, compareUrl: 'https://example.invalid', releaseUrl: 'https://example.invalid', webhookConfigured: true, updateCommand: 'git pull', checkedAt: 1 } }));
  await page.route('**/api/admin/updates/progress', r => fake.down
    ? r.fulfill({ status: 502, body: 'Bad Gateway' })
    : r.fulfill({ json: { supported: true, updated: false, startedAt: 1, finishedAt: 0, now: Date.now(), ...fake.progress } }));
  await page.route('**/api/admin/updates/apply', r => { fake.applied += 1; return r.fulfill(fake.apply); });
  await page.goto('/admin');
  return { page, fake, view };
};
const at = (step, lines, more = {}) => ({ state: 'running', step, steps: [0, step].map(s => ({ step: s, startedAt: Date.now() - 5000 })), lines, message: '', ...more });

test('follows an update through the restart and refreshes the page', async ({ browser, playwright, baseURL }, info) => {
  const { page, fake, view } = await open({ browser, playwright, baseURL });
  const button = page.getByRole('button', { name: 'Update now' });
  await expect(button).toBeVisible();
  fake.progress = at(4, ['4. Building bbbbbbb (the app keeps running)', 'Building frontend...']);
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Updating the app' });
  await expect(dialog.getByText('Building frontend...')).toBeVisible();
  await expect(dialog.locator('[aria-current=step]')).toContainText('Building the new version');
  expect(await page.evaluate(() => [...document.querySelectorAll('.backdrop-blur-md')].some(e => getComputedStyle(e).backdropFilter.includes('blur')))).toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('building.png') });

  await dialog.getByRole('button', { name: 'Hide' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /Show progress/ }).click();

  fake.progress = at(6, ['6. Switching to bbbbbbb']);
  await expect(dialog.locator('[aria-current=step]')).toContainText('Restarting the app');
  fake.down = true;
  await expect(dialog.getByText('This page reconnects on its own').first()).toBeVisible();
  const before = fake.loads;
  fake.down = false;
  fake.progress = at(7, ['Updated to bbbbbbb. Kept.'], { state: 'succeeded', updated: true, message: 'Updated to bbbbbbb. Kept.', finishedAt: Date.now() });
  await expect(page.getByText('Refreshing the page')).toBeVisible();
  await page.screenshot({ path: info.outputPath('done.png') });
  await expect.poll(() => fake.loads, { timeout: 10_000 }).toBe(before + 1);
  await expect(page.getByText(/^Updated to bbbbbbb/)).toBeVisible();
  await page.waitForTimeout(4000);
  expect(fake.loads, 'refreshes once').toBe(before + 1);
  await view.close();
});

test('says how to fix an update that fails', async ({ browser, playwright, baseURL }, info) => {
  const { page, fake, view } = await open({ browser, playwright, baseURL });
  const button = page.getByRole('button', { name: 'Update now' });
  await expect(button).toBeVisible();
  fake.progress = at(1, ['1. Checking the app', 'Stopped: the account you isn\'t allowed to use Docker'], {
    state: 'stopped', finishedAt: Date.now(), problem: 'docker_stale_login', message: 'The account you isn\'t allowed to use Docker', host: { user: 'you', appDir: '/srv/app', srcDir: '/srv/src' } });
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'The update stopped' });
  const fix = dialog.getByRole('region', { name: 'How to fix it' });
  await expect(dialog.locator('[aria-current=step]')).toContainText('Checking the app and Docker');
  await expect(fix).toContainText('older than that permission');
  await expect(fix).toContainText('sudo reboot');
  await dialog.getByRole('button', { name: 'Show details' }).click();
  await expect(dialog.getByLabel('Update log')).toContainText('1. Checking the app');
  await page.screenshot({ path: info.outputPath('failed.png') });
  expect(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth), 'nothing runs off the side').toBe(true);

  // The updater itself can't be reached.
  fake.apply = { status: 502, json: { message: 'Could not reach the updater on the server.', problem: 'updater_unreachable' } };
  await dialog.getByRole('button', { name: 'Try again' }).click();
  await expect(fix).toContainText('systemctl --user status lwa-updater');
  expect(fake.applied).toBe(2);
  await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
  await expect(page.getByText('The last update didn’t go through')).toBeVisible();
  await view.close();
});

test('says so when there was nothing to update', async ({ browser, playwright, baseURL }) => {
  const { page, fake, view } = await open({ browser, playwright, baseURL });
  const button = page.getByRole('button', { name: 'Update now' });
  await expect(button).toBeVisible();
  fake.progress = at(1, ['Already running this version. Nothing to do.'], { state: 'succeeded', message: 'Already running this version. Nothing to do.', finishedAt: Date.now() });
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Already up to date' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('listitem')).toHaveCount(0);
  const loads = fake.loads;
  await page.waitForTimeout(4000);
  expect(fake.loads, 'no refresh').toBe(loads);
  await view.close();
});
