import { expect, test } from '@playwright/test';

// The quick review after a lesson: a wrong answer, a right one, skipping, Escape, a server that fails, and none ready.
// Signs in as the learner tests/browser/run.sh made; the questions come from the fake AI (QUICK in tests/e2e/fake-ai.js).
const RIGHT = { 'How many owners does a value have?': 'One owner at a time', 'What does borrowing do?': 'Lends the value', 'When is a value dropped?': 'When its owner goes out of scope' };

test('a lesson ends with a quick review that never gets in the way', async ({ browser, playwright, baseURL }) => {
  const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } });
  const { user } = await (await api.post('/api/auth/login', { data: { email: process.env.LWA_LEARNER_EMAIL, password: process.env.LWA_LEARNER_PASSWORD } })).json();
  const title = `Quick ${Date.now()}`;
  const lessons = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map(t => ({ title: `Lesson ${t}`, concepts: ['c'], contentParts: [{ type: 'explanation', header: 'Text', content: 'Each value has one owner.' }] }));
  await api.post(`/api/users/${user.id}/import`, { data: { plans: [{ topic: 'Rust', title, autoWrite: false, modules: [{ title: 'Ownership', lessons }] }] } });
  const plan = (await (await api.get(`/api/users/${user.id}/plans`)).json()).find(p => p.title === title);
  const ids = plan.modules[0].lessons.map(l => l.id);
  const at = i => `/plans/${plan.id}/lessons/${ids[i]}`;

  const page = await (await browser.newContext({ storageState: await api.storageState() })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const box = page.getByRole('dialog', { name: 'Quick review' });
  const finish = page.getByRole('button', { name: 'Finish and continue' });
  const ready = i => expect.poll(async () => (await (await api.get(`/api/plans/${plan.id}/lessons/${ids[i]}/quick-review`)).json()).questions.length).toBe(3);
  const question = async () => (await box.getByRole('heading', { level: 2 }).last().textContent()).trim();
  const isDone = async i => (await (await api.get(`/api/plans/${plan.id}`)).json()).modules[0].lessons[i].completed;

  // All three questions, the first one wrong.
  await page.goto(at(0));
  await ready(0); // written because the lesson was opened
  await finish.click();
  await expect(box.getByText('1 of 3')).toBeVisible();
  expect(await isDone(0)).toBe(true); // finished before anything is asked
  const { width } = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const first = await question();
  await box.getByRole('button', { name: /this/ }).first().click();
  await expect(box.getByRole('status')).toContainText('Not quite');
  await expect(box.getByRole('status')).toContainText(RIGHT[first]); // said in words, not only by colour
  await expect(box.getByRole('status')).toContainText('The lesson says so.');
  // Code is shown as code, without its backticks.
  await expect(box.getByRole('status').locator('code')).toHaveText('so');
  await expect(box.getByRole('button', { name: 'Nor this one' }).locator('code')).toHaveText('this');
  const next = box.getByRole('button', { name: 'Next question' });
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box.getByText('2 of 3')).toBeVisible();
  await box.getByRole('button', { name: RIGHT[await question()] }).click();
  await expect(box.getByRole('status')).toContainText('Correct');
  await next.click();
  await box.getByRole('button', { name: RIGHT[await question()] }).click();
  await box.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(new RegExp(at(1) + '$'));
  await expect(box).toBeHidden();
  const spots = (await (await api.get('/api/weak-spots')).json()).items.filter(x => x.planTitle === title);
  expect(spots.map(x => x.question)).toEqual([first]);

  // The same question in Weak spots' practice (the Review page).
  const review = await page.context().newPage();
  await review.goto('/review?weak=1');
  await review.getByRole('button', { name: /Nor this one/ }).click();
  await expect(review.getByText('The lesson says so.')).toBeVisible();
  await review.close();

  // Skipped, then Escape: on to the next lesson each time.
  await ready(1);
  await finish.click();
  await box.getByRole('button', { name: 'Skip' }).click();
  await expect(page).toHaveURL(new RegExp(at(2) + '$'));
  await ready(2);
  await finish.click();
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(new RegExp(at(3) + '$'));

  // An answer that can't be checked can be tried again.
  await ready(3);
  await page.route('**/quick-review/*', r => (r.request().url().endsWith('/prepare') ? r.continue() : r.fulfill({ status: 500, json: { message: 'It broke.' } })));
  await finish.click();
  await box.getByRole('button', { name: /this/ }).first().click();
  await expect(box.getByRole('alert')).toBeVisible();
  await page.unroute('**/quick-review/*');
  await box.getByRole('button', { name: /this/ }).first().click();
  await expect(box.getByRole('status')).toContainText('Not quite');
  await box.getByRole('button', { name: 'Skip the rest' }).click();
  await expect(page).toHaveURL(new RegExp(at(4) + '$'));

  // Questions that never arrive are not waited for.
  await page.route('**/quick-review', () => {});
  const start = Date.now();
  await finish.click();
  await expect(page).toHaveURL(new RegExp(at(5) + '$'));
  expect(Date.now() - start).toBeLessThan(5000);
  await page.unroute('**/quick-review');

  expect(errors).toEqual([]);
  await api.delete(`/api/plans/${plan.id}`);
});
