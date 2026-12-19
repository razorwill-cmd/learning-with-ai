import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Learning Analytics: measured results only, the same progress as the knowledge map, and every button leads somewhere useful.
const question = n => ({ question: `Question ${n}?`, options: ['a', 'b', 'c', 'd'], correctOptionIndex: 0, explanation: 'Because.' });
const lesson = title => ({ title, concepts: [title], contentParts: [{ type: 'explanation', header: 'Step', content: 'Text.' }] });
const COURSES = [
  { title: 'Building and Training AI Models From Scratch: A Complete Hands-On Guide', modules: [
    { title: 'What Is an AI Model? The Big Picture, From Data to Predictions', quiz: [1, 2, 3, 4].map(question), lessons: [lesson('Models everywhere'), lesson('How machines learn')] },
    ...Array.from({ length: 11 }, (_, i) => ({ title: `Later module ${i + 2}`, lessons: [] })),
  ] },
  { title: 'Docker Fundamentals', modules: [{ title: 'Images', quiz: [5, 6].map(question), lessons: [lesson('Layers')] }, { title: 'Networks', lessons: [] }] },
];

test('analytics shows what is true and what to do next', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-la-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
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

  // Nothing measured yet: it says so, with no made-up numbers.
  await page.goto('/analytics');
  await expect(page.getByText('No reviews yet')).toBeVisible();
  await expect(page.getByText('No quizzes yet', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start a course' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start review' })).toHaveCount(0);
  expect(await sideways()).toEqual([]);

  await post(`/api/users/${user.id}/import`, { plans: COURSES.map(c => ({ topic: c.title, autoWrite: false, ...c })) });
  const plans = await get(`/api/users/${user.id}/plans`);
  const [ai, docker] = COURSES.map(c => plans.find(p => p.title === c.title));
  await post(`/api/plans/${docker.id}/lessons/${docker.modules[0].lessons[0].id}/complete`);
  await post(`/api/plans/${docker.id}/modules/${docker.modules[0].id}/quiz/result`, { answers: [1, 0] });
  for (const l of ai.modules[0].lessons) await post(`/api/plans/${ai.id}/lessons/${l.id}/complete`);
  await post(`/api/plans/${ai.id}/modules/${ai.modules[0].id}/quiz/result`, { answers: [1, 1, 1, 0] });

  const data = await get('/api/learning/analytics');
  const graph = await get('/api/knowledge-graph');
  // Every lesson written so far is done, but that is one module of twelve.
  expect(data.courses.find(c => c.id === ai.id).percent).toBe(8);
  for (const c of data.courses) expect(c.percent).toBe(graph.courses.find(g => g.id === c.id).percent);
  expect(data.courses[0].id).toBe(ai.id); // studied last
  expect(data.needsWork.map(w => [w.moduleId, w.missed, w.questions])).toEqual([[ai.modules[0].id, 3, 4], [docker.modules[0].id, 1, 2]]);
  expect(data.needsWork[0].lessonId).toBeNull(); // a quiz question is about the whole module, not one lesson
  expect(data.weeks).toHaveLength(8);
  expect(data.weeks[7]).toMatchObject({ lessons: 3, quizzes: 2 });

  await expect.poll(async () => (await get('/api/review')).due, { timeout: 20_000 }).toBe(6); // a test "day" is 2 seconds
  await page.goto('/analytics');
  await page.evaluate(() => document.fonts.ready);
  const today = page.getByRole('region', { name: 'Today' });
  await expect(today.getByText('6 questions ready to review')).toBeVisible();
  await expect(today.getByText(/^Quiz: What Is an AI Model/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Study days' }).getByRole('gridcell')).toHaveCount(84);
  await expect(page.getByRole('listitem', { name: 'Ready now: 6' })).toBeVisible();
  await expect(page.locator(`[data-course="${ai.id}"]`).getByText('8%', { exact: true })).toBeVisible();
  await expect(page.locator(`[data-course="${ai.id}"]`).getByRole('listitem', { name: /^Module 2, Later module 2: not open yet/ })).toBeVisible();
  expect(await sideways()).toEqual([]);
  await page.screenshot({ path: info.outputPath('page.png') });

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export Report/ }).click()]);
  const report = await readFile(await download.path(), 'utf8');
  expect(report).toContain('— 8% (0/12 modules passed, quiz average 25%)');
  expect(report).toContain('3 of 4 questions to practice');

  // Practice is for that module only, though another has a missed question too.
  await page.locator('[data-needs-work="practice"]').first().getByRole('link', { name: 'Practice' }).click();
  await expect(page.getByText(/The questions you missed in “What Is an AI Model/)).toBeVisible();
  expect((await get(`/api/review?weak=1&module=${ai.modules[0].id}`)).cards).toHaveLength(3);
  expect((await get('/api/review?weak=1')).cards).toHaveLength(4);

  // One review answered: a measured result appears.
  const card = (await get('/api/review')).cards[0];
  await post(`/api/review/${card.moduleId}/${card.position}`, { answer: 'a' });
  await page.goto('/analytics');
  await expect(page.getByText('of 1 answer', { exact: true })).toBeVisible();
  await today.getByRole('link', { name: 'Start review' }).click();
  await expect(page).toHaveURL(/\/review$/);
  expect(errors).toEqual([]);
});
