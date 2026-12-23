/* global document, getComputedStyle, localStorage, process */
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

test('course outline keeps lesson locks, shows progress and jumps to modules even with filters active', async ({ page, request }, info) => {
  test.setTimeout(50000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const reg = await request.post('/api/auth/register', { data: { name: 'Elena', email: 'outline-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { user, token } = await reg.json();
  const headers = { Authorization: 'Bearer ' + token };
  const titles = ['Getting started with Rust', 'Variables, data types, and basic operations', 'Control flow and pattern matching',
    'Ownership and borrowing', 'Structs and methods', 'Enums and collections', 'Error handling', 'Traits and generics',
    'Testing and debugging', 'Concurrency', 'Building a web service', 'Capstone project'];
  const modules = titles.map((title,i) => ({
    title, quiz, quizPassed: i === 0, quizScore: i === 0 ? 80 : undefined,
    description: i === 1 ? 'Work with variables, numbers, strings, and expressions in Rust.' : 'Explore the core ideas through practical examples.',
    lessons: i === 1 ? [
      ['Introducing let bindings', 'Declare variables and give values meaningful names.'],
      ['Immutability and mutability', 'Use mut when a value needs to change.'],
      ['Booleans and comparison operations', 'Use true and false to compare values and express conditions.'],
      ['Characters and strings', 'Represent text with characters, string slices, and owned strings.'],
      ['Tuples and arrays', 'Store several values together.'],
    ].map(([name,description],j) => ({ ...lesson(name), description, completed: j < 2 })) :
      i === 0 ? [{ ...lesson('Your first Rust program'), completed: true }] : [],
  }));
  const imported = await request.post('/api/users/' + user.id + '/import', { headers, data: { plans: [{
    title: 'Rust Programming from Scratch: From First Program to Safe, Fast Real-World Applications',
    topic: 'Rust', modules, autoWrite: false, preferences: { level: 'new', minutes: 40, depth: 'standard', goal: 'Build reliable applications.' },
  }] } });
  expect(imported.ok()).toBeTruthy();
  const [plan] = await (await request.get('/api/users/' + user.id + '/plans', { headers })).json();
  await page.addInitScript(t => {
    localStorage.setItem('authToken', t);
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
  }, token);
  await page.goto('/plans/' + plan.id, { waitUntil: 'networkidle' });
  const outline = page.locator('#plan-view');
  const course = page.locator('.course-page');
  const button = name => course.getByRole('button', { name, exact: true });
  const search = course.getByRole('searchbox', { name: 'Search course outline' });
  const progress = course.getByRole('complementary', { name: 'Progress' });
  const showNavigator = async () => {
    const toggle = progress.getByRole('button', { name: 'Modules' });
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  };
  const take = name => page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  await expect(progress).toContainText('1 of 12');
  await expect(progress).toContainText('80%');
  await expect(outline.locator('[aria-current=step]')).toContainText('Booleans and comparison operations');
  await take('course-view');
  for (const theme of ['light','mixed','dark']) {
    for (const accent of ['blue','indigo','purple','pink','red','orange','yellow','green','graphite','teal']) {
      const result = await course.evaluate((el, [theme, accent]) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.accent = accent;
        const style = getComputedStyle(el.querySelector('.course-art'));
        const tint = 'rgb(' + style.getPropertyValue('--accent').trim().split(/\s+/).join(', ') + ')';
        return [el.scrollWidth <= el.clientWidth + 1, style.color === tint];
      }, [theme,accent]);
      expect(result, theme + ' ' + accent).toEqual([true,true]);
    }
    if (theme === 'light') await take('course-light');
  }
  await button('Remaining').click();
  await expect(outline).not.toContainText('Getting started with Rust');
  await expect(outline).not.toContainText('Immutability and mutability');
  await search.fill('Characters and strings');
  const locked = outline.getByRole('button', { name: /Characters and strings/ });
  await expect(locked).toBeDisabled();
  await expect(locked).toContainText('Opens after the lesson before');
  await take('course-search');
  await search.fill('not a real module');
  await expect(outline.getByRole('status')).toContainText('No matching');
  await showNavigator();
  const nav = progress.getByRole('navigation', { name: 'Jump to module' });
  await nav.getByRole('button', { name: /Getting started with Rust/ }).click();
  await expect(search).toHaveValue('');
  await expect(button('Remaining')).toHaveAttribute('aria-pressed', 'false');
  await expect(outline.getByRole('button', { name: /Your first Rust program/ })).toBeEnabled();
  await showNavigator();
  await nav.getByRole('button', { name: /Control flow and pattern matching/ }).click();
  await expect(outline.getByRole('button', { name: /Control flow and pattern matching/ })).toBeDisabled();
  await button('Current module').click();
  await expect(outline.getByRole('button', { name: /Variables, data types/ })).toBeFocused();
  await course.getByRole('tab', { name: 'Map' }).click();
  const stops = outline.getByRole('button', { name: /^Module \d+:/ });
  await expect(stops).toHaveCount(modules.length);
  await expect.poll(() => stops.evaluateAll(nodes => {
    const boxes = nodes.map(node => node.getBoundingClientRect());
    return boxes.every((a, i) => boxes.slice(i + 1).every(b =>
      a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
  })).toBe(true);
  await outline.getByRole('button', { name: /^Module 1: Getting started with Rust/ }).click();
  await expect(outline.getByRole('button', { name: /Your first Rust program/ })).toBeEnabled();
  if (info.project.name === 'phone') {
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(course.getByRole('button', { name: 'Remaining' })).toBeVisible();
    expect(await course.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await button('Continue').click();
  await expect(page).toHaveURL(new RegExp('/lessons/' + plan.modules[1].lessons[2].id + '$'));
  expect(errors).toEqual([]);
});
