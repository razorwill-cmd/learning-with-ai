/* global document, localStorage, process, getComputedStyle, Buffer */
import { expect, test } from '@playwright/test';

// Intercept failed refreshes before they can be handled by the offline cache.
test.use({ serviceWorkers: 'block' });

// Review: a start screen when more than a quick round is ready, rounds of questions and flashcards, a missed question
// coming back in the round, "Right, but I guessed", and the summary at the end. A test "day" is 2 seconds.
const QUESTIONS = Array.from({ length: 12 }, (_, i) => ({ question: `Question ${i + 1}?`, options: ['Right', 'Wrong A', 'Wrong B', 'Wrong C'], correctOptionIndex: 0, explanation: 'Because.' }));

test('review comes in rounds that are easy to get through', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-review-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  const headers = { Authorization: `Bearer ${token}` };
  const get = async path => (await request.get(path, { headers })).json();
  const post = (path, data) => request.post(path, { headers, data });
  const sideways = () => page.locator('.page').evaluate(e => {
    const right = e.getBoundingClientRect().right;
    return [...e.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > right + 1).map(x => x.textContent.slice(0, 40));
  });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);

  // Nothing yet.
  await page.goto('/review');
  await expect(page.getByRole('heading', { name: 'Your review starts with a lesson' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Your flashcards' })).toBeVisible();

  const lesson = { title: 'Basics', concepts: ['c'], contentParts: [{ type: 'explanation', header: 'Text', content: 'Text.' }] };
  await post(`/api/users/${user.id}/import`, { plans: [{ topic: 'Rust', title: 'Rust Programming', autoWrite: false, modules: [{ title: 'Ownership', quiz: QUESTIONS, lessons: [lesson] }] }] });
  const plan = (await get(`/api/users/${user.id}/plans`)).find(p => p.title === 'Rust Programming');
  expect((await post(`/api/plans/${plan.id}/lessons/${plan.modules[0].lessons[0].id}/complete`)).ok()).toBeTruthy();
  // Three missed, nine right.
  expect((await post(`/api/plans/${plan.id}/modules/${plan.modules[0].id}/quiz/result`, { answers: QUESTIONS.map((_, i) => (i < 3 ? 1 : 0)) })).ok()).toBeTruthy();
  expect((await post('/api/flashcards', { front: 'What is TCP?', back: 'A protocol' })).ok()).toBeTruthy();
  await expect.poll(async () => (await get('/api/review')).due, { timeout: 20_000 }).toBe(12);
  const review = await get('/api/review');
  expect(review.cards.slice(0, 3).map(c => c.weak)).toEqual([true, true, true]); // weak spots first
  expect(review.flashcardsDue).toBe(1);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Study coach' })).toContainText('13 items ready to review');
  expect(review.courses).toEqual([{ planId: plan.id, title: 'Rust Programming', due: 12 }]);

  // More than a quick round: choose.
  await page.goto('/review');
  const ready = page.getByRole('region', { name: 'Ready to review' });
  await expect(ready.getByRole('heading', { name: '13 items ready' })).toBeVisible();
  await expect(ready.getByText('3 are weak spots, so they come first.')).toBeVisible();
  await expect(ready.getByRole('listitem').filter({ hasText: 'Rust Programming' })).toContainText('12');
  await expect(ready.getByRole('listitem').filter({ hasText: 'Flashcards' })).toContainText('1');
  expect(await sideways()).toEqual([]);
  if (info.project.name !== 'phone') await expect(page.getByRole('link', { name: 'Review, 13 ready' })).toBeVisible();
  for (const theme of ['mixed', 'light', 'dark']) {
    await page.evaluate(t => {
      document.documentElement.dataset.theme = t;
      document.documentElement.dataset.accent = 'teal';
    }, theme);
    expect(await sideways()).toEqual([]);
  }
  await page.screenshot({ path: info.outputPath('start.png'), animations: 'disabled' });
  await ready.getByRole('button', { name: /Rust Programming/ }).click();
  await expect(ready.getByRole('heading', { name: '12 items ready' })).toBeVisible();
  await ready.getByRole('button', { name: /^Mini round: 5/ }).click();
  await expect(page.getByText('0 of 5', { exact: true })).toBeVisible();
  await expect(page.getByText('5 questions · 0 flashcards')).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.keyboard.press('1');
  await page.getByRole('button', { name: 'Choose another round' }).click();
  await ready.getByRole('button', { name: /Flashcards/ }).click();
  await expect(ready.getByRole('heading', { name: '1 item ready' })).toBeVisible();
  await ready.getByRole('button', { name: /All items/ }).click();
  await ready.getByRole('button', { name: /^Quick round: 10/ }).click();
  await expect(page.getByText('0 of 10', { exact: true })).toBeVisible();

  const option = text => page.locator('main button').filter({ hasText: new RegExp(`^\\d${text}$`) });
  let missed = false, guessedOnce = false;
  for (let turn = 0; turn < 12; turn++) {
    if (await page.getByRole('heading', { name: 'Round done' }).isVisible()) break;
    const show = page.getByRole('button', { name: 'Show the answer' });
    const question = page.locator('main h2').first();
    await expect(show.or(question)).toBeVisible();
    if (await show.isVisible()) {
      await show.click();
      await page.getByRole('button', { name: 'I knew it' }).click();
      continue;
    }
    if (!missed) {
      await page.screenshot({ path: info.outputPath('round.png') });
      await option('Wrong A').click();
      await expect(page.getByText('Not quite. It comes back at the end of this round.')).toBeVisible();
      missed = true;
      await page.getByRole('button', { name: 'Next' }).click();
      await expect(page.getByText('0 of 10 · 1 missed')).toBeVisible();
      continue;
    }
    await option('Right').click();
    await expect(page.getByText(/^Correct\. Coming back/)).toBeVisible();
    if (!guessedOnce) {
      await page.getByRole('button', { name: 'Right, but I guessed' }).click();
      await expect(page.getByRole('button', { name: 'Back tomorrow' })).toBeDisabled();
      guessedOnce = true;
      if (info.project.name === 'phone') await page.screenshot({ path: info.outputPath('question.png') });
      expect(await sideways()).toEqual([]);
    }
    await page.keyboard.press('Enter');
  }
  expect(guessedOnce).toBe(true);
  const done = page.getByRole('region', { name: 'Round done' });
  await expect(done.getByText('9 of 10 right first time.')).toBeVisible();
  await expect(done.getByRole('list', { name: 'Coming back' })).toBeVisible();
  const recap = done.getByRole('region', { name: 'Worth revisiting' });
  await expect(recap.locator('details')).toHaveCount(2);
  await recap.locator('summary').filter({ hasText: 'Missed' }).click();
  await expect(recap.getByText('Because.', { exact: true }).first()).toBeVisible();
  await expect(recap.getByRole('link', { name: /Review module/ }).first()).toHaveAttribute('href', /view=outline&module=/);
  expect(await sideways()).toEqual([]);
  await page.screenshot({ path: info.outputPath('done.png') });

  // Only a question just answered right can come back sooner: not one that is due.
  const due = (await get('/api/review')).cards;
  expect((await post(`/api/review/${due[0].moduleId}/${due[0].position}/guessed`)).status()).toBe(409);

  // The rest. (With 2-second days, some of the first round is already back.)
  await done.getByRole('button', { name: /^Keep going \(\d+ left\)$/ }).click();
  await expect(page.getByText(/^0 of \d+$/)).toBeVisible();
  while (!(await done.isVisible())) {
    const show = page.getByRole('button', { name: 'Show the answer' });
    await expect(show.or(option('Right')).or(done)).toBeVisible();
    if (await show.isVisible()) { await show.click(); await page.getByRole('button', { name: 'I knew it' }).click(); }
    else if (await option('Right').isVisible()) { await option('Right').click(); await expect(page.getByText(/^Correct\./)).toBeVisible(); await page.keyboard.press('Enter'); }
  }
  await expect(done.getByText(/^(\d+) of \1 right first time\.$/)).toBeVisible();
  await done.getByRole('button', { name: 'Back to Home' }).click();
  await expect(page).toHaveURL(/\/$/);

  // Back goes Home, whatever page was open before.
  await page.goto('/inbox');
  await page.goto('/review');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);

  // Weak-spot practice still starts at once, with no start screen.
  await page.goto('/review?weak=1');
  await expect(page.getByRole('heading', { name: 'Practice weak spots' })).toBeVisible();
  await expect(page.locator('main h2').first()).toHaveText(/Question \d+\?/);
  await expect(page.getByRole('button', { name: 'Right, but I guessed' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/weak-spots$/);
  expect(errors).toEqual([]);
});

test('a single imported flashcard survives retries and a failed refresh', async ({ page, request }) => {
  const login = await request.post('/api/auth/login', { data: { email: process.env.LWA_ADMIN_EMAIL, password: process.env.LWA_ADMIN_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const { token, user } = await login.json();
  expect(user.isAdmin).toBe(true);
  const headers = { Authorization: `Bearer ${token}` };
  expect((await request.get('/api/admin/features', { headers })).ok()).toBeTruthy();
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  await page.goto('/review');
  const deck = page.getByRole('region', { name: 'Your flashcards' });
  const back = 'A "quoted" answer,\n' + 'More detail. '.repeat(100).trim();
  const csv = 'front,back\r\n"One, two","' + back.replaceAll('"', '""') + '"\r\n';
  await deck.locator('input[type=file]').setInputFiles({ name: 'cards.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('heading', { name: '1 item ready' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Quick round/ })).toHaveCount(0);
  const cards = async () => (await (await request.get('/api/flashcards', { headers })).json()).cards;
  const [card] = await cards();
  expect(card).toMatchObject({ front: 'One, two', back });
  const path = `/api/flashcards/${card.id}`;
  try {
    const rate = knew => request.post(path + '/review', { headers, data: { knew } });
    expect((await rate('false')).status()).toBe(400);
    await page.getByRole('button', { name: 'Review all 1' }).click();
    await expect(page.getByText('0 of 1', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Show the answer' }).click();
    const face = page.locator('.fc-back');
    expect(await face.evaluate(el => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === 'auto')).toBe(true);
    // A failed refresh must not offer the just-completed deck again.
    await page.route('**/api/review?*', r => r.fulfill({ status: 500, json: { message: 'Refresh failed' } }));
    await page.getByRole('button', { name: 'I knew it' }).click();
    const summary = page.getByRole('region', { name: 'Round done' });
    await expect(summary.getByText('1 of 1 right first time.')).toBeVisible();
    await expect(summary.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(summary.getByRole('button', { name: /Keep going/ })).toHaveCount(0);
    const [saved] = await cards();
    expect(saved.stage).toBe(1);
    expect(await (await rate(false)).json()).toEqual(saved);
    await page.unroute('**/api/review?*');
    await summary.getByRole('button', { name: 'Try again' }).click();
    await expect(summary.getByRole('status')).toHaveCount(0);
    await expect(summary.getByRole('alert')).toHaveCount(0);
    await expect(summary.getByRole('button', { name: /Keep going/ })).toHaveCount(0);
  } finally {
    await request.delete(path, { headers });
  }
});

test('ending a flashcard round leaves unseen cards due and keeps the first miss', async ({ page, request }, info) => {
  const reg = await request.post('/api/auth/register', { data: { name: 'Rowan', email: 'recap-' + info.project.name + '-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { token } = await reg.json();
  const headers = { Authorization: 'Bearer ' + token };
  for (const [front, back] of [['What does DNS do?', 'Resolves domain names'], ['Name a transport protocol', 'TCP']]) {
    expect((await request.post('/api/flashcards', { headers, data: { front, back } })).ok()).toBeTruthy();
  }
  await page.addInitScript(t => {
    localStorage.setItem('authToken', t);
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
  }, token);
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto('/review');
  await expect(button('Show the answer')).toBeVisible();
  await page.screenshot({ path: info.outputPath('flashcard.png') });
  await button('Show the answer').click();
  await button('Not yet').click();
  await button('Pause').click();
  await button('Resume').click();
  await button('Pause').click();
  await button('End round').click();
  await expect(page.getByText('0 of 1 right first time.')).toBeVisible();
  await expect(page.locator('dt').filter({ hasText: 'Skipped' }).locator('..')).toContainText('1');
  await expect(page.locator('.review-recap details')).toHaveCount(1);
  await expect(button('Keep going (1 left)')).toBeVisible();
  if (info.project.name !== 'phone') await expect(page.getByRole('link', { name: 'Review, 1 ready' })).toBeVisible();
  await button('Keep going (1 left)').click();
  await button('Skip').click();
  await expect(page.getByRole('heading', { name: 'Nothing answered' })).toBeVisible();
  await expect(button('Keep going (1 left)')).toBeVisible();
});
