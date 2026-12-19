import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

// The course page says what is next and has one button for it: the next lesson, then the module's quiz once every
// lesson is done. The rarer tools sit under More.
const quiz = Array.from({ length: 10 }, (_, i) => ({ question: `Question ${i + 1}?`, options: ['Right', 'Wrong A', 'Wrong B', 'Wrong C'], correctOptionIndex: 0, explanation: 'Because.' }));
const lesson = title => ({ title, concepts: ['c'], contentParts: [{ type: 'explanation', header: 'Text', content: 'Text.' }] });

test('the course page leads to the next lesson, then the quiz', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-course-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  const headers = { Authorization: `Bearer ${token}` };
  const get = async path => (await request.get(path, { headers })).json();
  const sideways = () => page.locator('.page').evaluate(e => {
    const right = e.getBoundingClientRect().right;
    return [...e.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > right + 1).map(x => x.textContent.slice(0, 40));
  });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [{ topic: 'Rust', title: 'Rust Programming', autoWrite: false, modules: [
    { title: 'Ownership', quiz, lessons: [lesson('Owners'), lesson('Moves')] },
    { title: 'Borrowing', quiz, lessons: [lesson('Borrows')] },
  ] }] } });
  const plan = (await get(`/api/users/${user.id}/plans`)).find(p => p.title === 'Rust Programming');
  const [own] = plan.modules;

  await page.goto(`/plans/${plan.id}`);
  await expect(page.getByText('0% done · Module 1 of 2 · Next: Owners')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Roleplay simulator' })).toHaveCount(0); // under More now
  await page.getByRole('button', { name: 'More' }).click();
  for (const name of ['Course podcast', 'Roleplay simulator', 'Test out of modules', 'Export course']) await expect(page.getByRole('button', { name })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Export SCORM 1.2' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await sideways()).toEqual([]);
  await page.screenshot({ path: info.outputPath('course.png') });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/lessons/${own.lessons[0].id}$`));

  // Every lesson done: the quiz is next.
  for (const l of own.lessons) await request.post(`/api/plans/${plan.id}/lessons/${l.id}/complete`, { headers });
  await page.goto(`/plans/${plan.id}`);
  await expect(page.getByText('Next: the quiz on Ownership')).toBeVisible();
  await expect(page.getByText('Quiz ready', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Take the quiz' }).first().click();
  await expect(page.getByText('Question 1 of 10 · 7 right to pass')).toBeVisible();
  await expect(page.getByText(/Exam mode/)).toHaveCount(0);
  expect(await sideways()).toEqual([]);
  expect(errors).toEqual([]);
});

test('a learner can open and pass an admin-assigned quiz without lessons', async ({ page, request, playwright, baseURL }, info) => {
  const learner = await request.post('/api/auth/register', { data: { name: 'Quinn', email: `quiz-only-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(learner.ok()).toBeTruthy();
  const { token, user } = await learner.json();
  const admin = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } });
  let planId;
  try {
    const login = await admin.post('/api/auth/login', { data: { email: process.env.LWA_ADMIN_EMAIL, password: process.env.LWA_ADMIN_PASSWORD } });
    expect((await login.json()).user.isAdmin).toBe(true);
    const assigned = await admin.post('/api/admin/cohorts/quiz-cohort', { data: {
      cohortName: 'Assessment group', quizTitle: 'Rust basics', questions: quiz.slice(0, 2), memberIds: [user.id],
    } });
    expect(assigned.status()).toBe(201);
    planId = (await assigned.json()).planId;
  } finally {
    await admin.dispose();
  }
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  await page.goto('/');
  await page.getByRole('button', { name: 'Go to the quiz' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1?' })).toBeVisible();
  await page.goto(`/plans/${planId}`);
  const header = page.locator('main header').filter({ hasText: 'Rust basics' });
  await expect(header).toContainText('Next: the quiz on Rust basics');
  await header.getByRole('button', { name: 'Take the quiz' }).click();
  const finish = async answer => {
    // The results page also contains the answer text while a retake is opening.
    const option = page.getByRole('button').filter({ has: page.getByText(answer, { exact: true }) });
    await expect(page.getByRole('heading', { name: 'Question 1?', exact: true })).toBeVisible();
    await option.click();
    await page.getByRole('button', { name: /Next question/ }).click();
    await expect(page.getByRole('heading', { name: 'Question 2?', exact: true })).toBeVisible();
    await option.click();
    await page.getByRole('button', { name: 'Finish quiz' }).click();
  };
  await finish('Wrong A');
  await expect(page.getByRole('heading', { name: 'Not yet' })).toBeVisible();

  // Save one missed question, fail on the second, then retry without duplicating the first.
  const saves = [];
  await page.route('**/api/flashcards', route => {
    if (route.request().method() !== 'POST') return route.continue();
    saves.push(route.request().postDataJSON().front);
    return saves.length === 2 ? route.fulfill({ status: 500, json: { message: 'Try again' } }) : route.continue();
  });
  await page.getByRole('button', { name: '+ Add all missed to Flashcards (2)' }).click();
  await page.getByRole('button', { name: '+ Add all missed to Flashcards (1)' }).click();
  await expect(page.getByRole('button', { name: /All missed saved/ })).toBeDisabled();
  expect(saves).toEqual(['Question 1?', 'Question 2?', 'Question 2?']);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await finish('Right');
  await expect(page.getByRole('heading', { name: 'You passed' })).toBeVisible();
  await expect(page.getByText('You finished the course.')).toBeVisible();
});
