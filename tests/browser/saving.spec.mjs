import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

async function learner(page, request) {
  const email = `save-${crypto.randomUUID()}@example.invalid`;
  const password = 'Long-pass-123!x';
  const res = await request.post('/api/auth/register', { data: { name: 'Rae', email, password } });
  expect(res.status()).toBe(201);
  const { token, user } = await res.json();
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  const headers = { Authorization: `Bearer ${token}` };
  const get = async path => (await request.get(path, { headers })).json();
  const post = async (path, data) => {
    const response = await request.post(path, { headers, data });
    expect(response.ok(), path).toBeTruthy();
  };
  return { user, post, get, email, password };
}

test('leaving Notes and cancelling deletion both preserve the last edit', async ({ page, request }) => {
  const { user, get, post } = await learner(page, request);
  const path = `/api/users/${user.id}/notes`;
  await post(path, { title: 'Draft', content: 'Original' });
  await page.goto('/notes');
  const editor = page.getByPlaceholder(/Write in Markdown/);
  await expect(editor).toHaveValue('Original');
  await editor.fill('Cancel keeps this');
  await page.getByRole('button', { name: 'Delete note' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(async () => (await get(path))[0].content).toBe('Cancel keeps this');
  await editor.fill('Last edit before leaving');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(async () => (await get(path))[0].content).toBe('Last edit before leaving');
});

test('a failed save stays editable and a slow save cannot overwrite a newer edit', async ({ page, request }) => {
  const { user, get, post } = await learner(page, request);
  const path = `/api/users/${user.id}/notes`;
  await post(path, { title: 'Draft', content: 'Original' });
  await page.route('**/api/users/*/notes', r => r.fulfill({ status: 503, json: { message: 'Notes are resting' } }), { times: 1 });
  await page.goto('/notes');
  await expect(page.getByText('Notes are resting')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  const editor = page.getByPlaceholder(/Write in Markdown/);
  await expect(editor).toHaveValue('Original');
  const saves = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/api/notes/*', async route => {
    saves.push(route.request().postDataJSON().content);
    if (saves.length === 1) return route.fulfill({ status: 503, json: { message: 'Save failed' } });
    if (saves.length === 2) await gate;
    await route.continue();
  });
  await editor.fill('First edit');
  await editor.press('Control+s');
  const retry = page.getByRole('button', { name: 'Retry save' });
  await expect(retry).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await expect(editor).toHaveValue('First edit');
  await retry.click();
  await expect.poll(() => saves.length).toBe(2);
  await editor.fill('Second edit');
  await editor.press('Control+s');
  await expect(page.getByText('Saving…', { exact: true })).toBeVisible();
  release();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  expect(saves).toEqual(['First edit', 'First edit', 'Second edit']);
  expect((await get(path))[0].content).toBe('Second edit');

  // Signing out waits for a save. If it fails the learner can stay and retry.
  await page.unroute('**/api/notes/*');
  await page.route('**/api/notes/*', r => r.fulfill({ status: 503, json: { message: 'Offline' } }));
  await editor.fill('Keep this on sign-out');
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  const warning = page.getByRole('alertdialog', { name: 'Leave unsaved notes?' });
  await warning.getByRole('button', { name: 'Cancel' }).click();
  await expect(editor).toHaveValue('Keep this on sign-out');
  await page.unroute('**/api/notes/*');
  await retry.click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  expect((await get(path))[0].content).toBe('Keep this on sign-out');

  // A failed DELETE must leave the last unsaved revision available to Retry.
  await page.route('**/api/notes/*', route => route.fulfill({
    status: 503, json: { message: route.request().method() === 'DELETE' ? 'Delete unavailable' : 'Save unavailable' },
  }));
  await editor.fill('Keep this if deletion fails');
  await editor.press('Control+s');
  await expect(retry).toBeVisible();
  await page.getByRole('button', { name: 'Delete note' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete note' }).click();
  await expect(page.getByText('Delete unavailable')).toBeVisible();
  await expect(editor).toHaveValue('Keep this if deletion fails');
  await page.unroute('**/api/notes/*');
  await retry.click();
  await expect.poll(async () => (await get(path))[0].content).toBe('Keep this if deletion fails');
});

test('a failed course load is retryable and a failed refresh after grading keeps the result', async ({ page, request }) => {
  const { user, get, post } = await learner(page, request);
  const quiz = [{ question: 'Choose one', options: ['Alpha', 'Beta'], correctOptionIndex: 0, explanation: 'Because.' }];
  await post(`/api/users/${user.id}/import`, { plans: [{ topic: 'Letters', title: 'Letters', autoWrite: false, modules: [{ title: 'First', quiz, lessons: [] }] }] });
  const [plan] = await get(`/api/users/${user.id}/plans`);
  const planUrl = `/plans/${plan.id}`;
  const quizUrl = planUrl + '/modules/' + plan.modules[0].id + '/quiz';
  const failOnce = () => page.route('**/api' + planUrl, r => r.fulfill({ status: 503, json: { message: 'Course temporarily unavailable' } }), { times: 1 });
  await failOnce();
  await page.goto(quizUrl);
  await expect(page.getByText('Course temporarily unavailable')).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText('Alpha', { exact: true }).click();
  let submissions = 0;
  page.on('request', req => { if (req.url().endsWith(quizUrl + '/result')) submissions++; });
  await failOnce();
  await page.getByRole('button', { name: 'Finish quiz' }).click();
  await expect(page.getByRole('heading', { name: 'You passed' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByText('Finished: every module passed.')).toBeVisible();
  expect(submissions).toBe(1);
});

test('a late 401 from the previous session leaves the new account signed in', async ({ page, request }) => {
  await learner(page, request);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let delayed = false;
  await page.route('**/api/review?*', async route => {
    delayed = true;
    await gate;
    await route.fulfill({ status: 401, json: { message: 'Old session expired' } });
  }, { times: 1 });
  await page.goto('/');
  await expect.poll(() => delayed).toBe(true);
  const account = page.getByRole('button', { name: 'Account menu' });
  await account.click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
  await page.locator('#login-card-form input[type=email]').fill(process.env.LWA_ADMIN_EMAIL);
  await page.locator('#login-card-form input[type=password]').fill(process.env.LWA_ADMIN_PASSWORD);
  await page.locator('button[form="login-card-form"]').click();
  await expect(account).toBeVisible();
  const received = page.waitForResponse(r => r.url().includes('/api/review?') && r.status() === 401);
  release();
  await (await received).finished();
  await account.click();
  await page.getByRole('menuitem', { name: 'Admin', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(account).toBeVisible();
});
