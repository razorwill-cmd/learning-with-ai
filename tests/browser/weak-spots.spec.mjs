import { expect, test } from '@playwright/test';

// Weak spots: grouped by course and module, answers hidden until asked for, where each question came from, how close it
// is to leaving the list, one way to explain it, and practice per module. A test "day" is 2 seconds.
const quiz = n => Array.from({ length: n }, (_, i) => ({ question: `Quiz question ${i + 1}?`, options: ['Right', 'Wrong A', 'Wrong B', 'Wrong C'], correctOptionIndex: 0, explanation: 'Because.' }));
const lesson = title => ({ title, concepts: ['c'], contentParts: [{ type: 'explanation', header: 'Text', content: 'Each value has one owner.' }] });

test('weak spots turn into practice, a module at a time', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-weak-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  const headers = { Authorization: `Bearer ${token}` };
  const get = async path => (await request.get(path, { headers })).json();
  const post = async (path, data) => { const r = await request.post(path, { headers, data }); expect(r.ok(), path).toBeTruthy(); return r; };
  const sideways = () => page.locator('.page').evaluate(e => {
    const right = e.getBoundingClientRect().right;
    return [...e.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > right + 1).map(x => x.textContent.slice(0, 40));
  });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);

  await page.goto('/weak-spots');
  await expect(page.getByRole('heading', { name: 'No weak spots right now' })).toBeVisible();

  await post(`/api/users/${user.id}/import`, { plans: [{ topic: 'Rust', title: 'Rust Programming', autoWrite: false, modules: [
    { title: 'Ownership', quiz: quiz(3), lessons: [lesson('Owners')] },
    { title: 'Borrowing', quiz: quiz(2), lessons: [lesson('Borrows')] },
  ] }] });
  const plan = (await get(`/api/users/${user.id}/plans`)).find(p => p.title === 'Rust Programming');
  const [own, bor] = plan.modules;
  for (const m of plan.modules) await post(`/api/plans/${plan.id}/lessons/${m.lessons[0].id}/complete`);
  await post(`/api/plans/${plan.id}/modules/${own.id}/quiz/result`, { answers: [1, 1, 0] });
  await post(`/api/plans/${plan.id}/modules/${bor.id}/quiz/result`, { answers: [1, 0] });
  // A question from the quick review after a lesson, missed.
  const at = `/api/plans/${plan.id}/lessons/${own.lessons[0].id}/quick-review`;
  await post(`${at}/prepare`);
  await expect.poll(async () => (await get(at)).questions.length, { timeout: 20_000 }).toBe(3);
  await post(`${at}/0`, { answer: 'Not this one' });

  const items = (await get('/api/weak-spots')).items;
  expect(items).toHaveLength(4);
  expect(items.filter(w => w.lessonId === own.lessons[0].id)).toHaveLength(1);
  expect(items.every(w => w.rightInARow === 0 && w.dueAt > 0)).toBe(true);

  await page.goto('/weak-spots');
  await expect(page.getByText('4 questions to get right twice in a row.', { exact: false })).toBeVisible();
  const course = page.getByRole('region', { name: 'Rust Programming' });
  await expect(course.getByRole('heading', { name: /^Ownership · 3 questions$/ })).toBeVisible();
  await expect(course.getByRole('heading', { name: /^Borrowing · 1 question$/ })).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0); // only past 20

  const fromLesson = page.locator('[data-weak]', { hasText: 'How many owners does a value have?' });
  await expect(fromLesson.getByText(/^Missed once · 0 of 2 right · (ready in Review now|back in Review later today)$/)).toBeVisible();
  await expect(fromLesson.getByRole('link', { name: 'Go to the lesson' })).toHaveAttribute('href', `/plans/${plan.id}/lessons/${own.lessons[0].id}`);
  await expect(page.locator('[data-weak]', { hasText: 'Quiz question 1?' }).first().getByRole('link', { name: 'Go to the course' })).toBeVisible();

  // Answers stay hidden until asked for.
  await expect(fromLesson.getByText('One owner at a time')).toBeHidden();
  await fromLesson.getByText('Show answer').click();
  await expect(fromLesson.getByText('One owner at a time')).toBeVisible();
  await page.getByRole('switch', { name: 'Show all answers' }).click();
  await expect(page.locator('[data-weak] details[open]')).toHaveCount(4);
  expect(await sideways()).toEqual([]);
  await page.screenshot({ path: info.outputPath('weak.png'), fullPage: true });
  await page.getByRole('switch', { name: 'Show all answers' }).click();
  await expect(page.locator('[data-weak] details[open]')).toHaveCount(0);

  // One explanation, then another way.
  await expect(fromLesson.getByRole('button', { name: 'Explain it another way' })).toHaveCount(0);
  await fromLesson.getByRole('button', { name: 'Explain it' }).click();
  await expect(fromLesson.getByRole('status')).not.toBeEmpty({ timeout: 20_000 });
  await expect(fromLesson.getByRole('button', { name: 'Explain it another way' })).toBeVisible();

  // Practice one module.
  await course.getByRole('link', { name: 'Practice these' }).nth(1).click();
  await expect(page).toHaveURL(`/review?weak=1&module=${encodeURIComponent(bor.id)}`);
  await expect(page.getByText('0 of 1', { exact: true })).toBeVisible();
  await page.goto('/weak-spots');
  await page.getByRole('button', { name: 'Practice all 4' }).click();
  await expect(page.getByText('0 of 4', { exact: true })).toBeVisible();

  await page.goto('/inbox');
  await page.goto('/weak-spots');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});

test('Practice all includes more than twenty weak spots', async ({ request }, info) => {
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-many-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  const headers = { Authorization: `Bearer ${token}` };
  const get = async path => (await request.get(path, { headers })).json();
  const post = async (path, data) => expect((await request.post(path, { headers, data })).ok(), path).toBeTruthy();
  await post(`/api/users/${user.id}/import`, { plans: [{ topic: 'Rust', title: 'Rust', autoWrite: false, modules: [
    { title: 'Ownership', quiz: quiz(21), lessons: [lesson('Owners')] },
  ] }] });
  const [plan] = await get(`/api/users/${user.id}/plans`);
  const [mod] = plan.modules;
  await post(`/api/plans/${plan.id}/lessons/${mod.lessons[0].id}/complete`);
  await post(`/api/plans/${plan.id}/modules/${mod.id}/quiz/result`, { answers: Array(21).fill(1) });
  const { items } = await get('/api/weak-spots');
  expect(items).toHaveLength(21);
  for (const suffix of ['', '&module=' + mod.id]) {
    const { cards } = await get('/api/review?weak=1' + suffix);
    expect(cards.map(c => c.position)).toEqual(items.map(c => c.position));
  }
});
