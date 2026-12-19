import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// The Study Planner: it counts the whole course, a day can be finished, target dates can be met, and the calendar file
// says what the page says.
const quiz = [{ question: 'Q?', options: ['a', 'b', 'c', 'd'], correctOptionIndex: 0, explanation: 'Because.' }];
const lesson = title => ({ title, concepts: [title], contentParts: [{ type: 'explanation', header: 'Step', content: 'Text.' }] });
const COURSES = [
  { title: 'Building and Training AI Models From Scratch: A Complete Hands-On Guide', preferences: { level: 'new', minutes: 40, depth: 'deep', goal: '' }, modules: [
    { title: 'What Is an AI Model? The Big Picture, From Data to Predictions', quiz, lessons: ['Models everywhere', 'How machines learn', 'Data', 'Training'].map(lesson) },
    ...Array.from({ length: 11 }, (_, i) => ({ title: `Later module ${i + 2}`, lessons: [] })),
  ] },
  { title: 'Docker Fundamentals', modules: [{ title: 'Images', quiz, lessons: [lesson('Layers')] }] },
];

test('the planner says what to do today and when you finish', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-sp-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  // In the browser's time zone, as the page asks: in the evening, UTC is already tomorrow.
  const headers = { Authorization: `Bearer ${token}`, 'X-Timezone-Offset': String(new Date().getTimezoneOffset()) };
  const get = async path => (await request.get(path, { headers })).json();
  const sideways = () => page.locator('.page').evaluate(e => {
    const right = e.getBoundingClientRect().right;
    return [...e.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > right + 1).map(x => x.textContent.slice(0, 40));
  });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);

  await page.goto('/planner');
  await expect(page.getByText('Nothing planned yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start a course' })).toBeVisible();

  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: COURSES.map(c => ({ topic: c.title, autoWrite: false, ...c })) } });
  const plans = await get(`/api/users/${user.id}/plans`);
  const [ai, docker] = COURSES.map(c => plans.find(p => p.title === c.title));

  // The long course: modules that are not written yet count too.
  await page.reload();
  await page.getByLabel('Add a course').click();
  await page.getByRole('option', { name: 'Building and Training AI Models From Scratch' }).click();
  await page.getByRole('button', { name: 'Add to plan' }).click();
  const aiRow = page.locator(`[data-course="${ai.id}"]`);
  await expect(aiRow.getByText(/^About 48 lessons and 12 quizzes left/)).toBeVisible();
  const alone = await get('/api/planner');
  const perLesson = alone.days.flatMap(d => d.entries).find(e => e.kind === 'lesson').minutes;
  expect(alone.courses[0].minutesLeft).toBe(48 * perLesson + 12 * 15);

  // A day off is a day off.
  const shown = new Date(`${alone.today}T00:00:00Z`);
  const tomorrow = new Date(+shown + 86_400_000).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  await page.getByLabel(tomorrow, { exact: true }).click();
  await page.getByRole('option', { name: 'Off' }).click();
  await expect(page.locator('[data-day]').first().getByText('Off')).toBeVisible();

  // Today holds an hour: both courses get a turn.
  await page.getByRole('button', { name: 'Add to plan' }).click();
  await expect(page.locator(`[data-course="${docker.id}"]`).getByText(/^1 lesson and 1 quiz left/)).toBeVisible();
  const todayName = shown.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  await page.getByLabel(todayName, { exact: true }).click();
  await page.getByRole('option', { name: '1 h 30 min', exact: true }).click();
  const today = page.getByRole('region', { name: /^Today/ });
  await expect(today.getByText('0 of 90 min done')).toBeVisible();
  await expect(today.getByText('Models everywhere')).toBeVisible();
  await expect(today.getByText('Layers')).toBeVisible();
  expect(await sideways()).toEqual([]);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath('page.png') });

  // A target that can't be met offers two ways out; each one works.
  const soon = new Date(+shown + 60 * 86_400_000).toISOString().slice(0, 10);
  const put = data => request.put(`/api/planner/courses/${ai.id}`, { headers, data });
  expect((await put({ targetDate: 'soon' })).status()).toBe(400);
  expect((await request.put('/api/planner/time', { headers, data: { week: [1, 2, 3] } })).status()).toBe(400);
  await put({ targetDate: soon });
  await page.reload();
  await expect(aiRow.locator('[data-late]')).toContainText(/after your target/);
  await aiRow.getByRole('button', { name: /^Move target to/ }).click();
  await expect(aiRow.locator('[data-late]')).toHaveCount(0);
  await put({ targetDate: soon });
  await page.reload();
  await aiRow.getByRole('button', { name: /more a week$/ }).click();
  await expect(aiRow.locator('[data-late]')).toHaveCount(0);
  const fixed = await get('/api/planner');
  expect(fixed.courses.find(c => c.id === ai.id).finish <= soon).toBe(true);
  expect(fixed.week.filter(m => m === 0)).toHaveLength(1); // the day off stays

  // The file matches the page: the same days, in the next 4 weeks.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Add to calendar' }).click()]);
  const ics = await readFile(await download.path(), 'utf8');
  const until = new Date(+shown + 28 * 86_400_000).toISOString().slice(0, 10);
  const planned = fixed.days.filter(d => d.day < until && (d.entries.length || d.reviews)).map(d => d.day);
  expect([...ics.matchAll(/UID:study-([\d-]+)@/g)].map(m => m[1])).toEqual(planned);

  await page.getByRole('radio', { name: 'Whole plan' }).click();
  await expect(page.locator('[data-week]').first()).toContainText('This week');
  expect(await sideways()).toEqual([]);

  // The day can be finished. What was done stays, ticked, and nothing takes its place.
  const week = Array(7).fill(30);
  await request.put('/api/planner/time', { headers, data: { week } });
  await request.delete(`/api/planner/courses/${docker.id}`, { headers });
  await request.post(`/api/plans/${ai.id}/lessons/${ai.modules[0].lessons[0].id}/complete`, { headers });
  await page.reload();
  await expect(today.getByText('Done for today')).toBeVisible();
  await expect(today.locator('[data-done="true"]')).toHaveText(/Models everywhere/);
  await expect(today.locator('[data-done="false"]')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('done.png') });
  await today.getByRole('link', { name: 'Go ahead' }).click();
  await expect(page).toHaveURL(new RegExp(`/lessons/${ai.modules[0].lessons[1].id}`));
  expect(errors).toEqual([]);
});
