import { expect, test } from '@playwright/test';

// Home starts with today: the planner's own list once a course is planned, and as it was before until then.
const quiz = [{ question: 'Q?', options: ['a', 'b', 'c', 'd'], correctOptionIndex: 0, explanation: 'Because.' }];
const lesson = title => ({ title, concepts: [title], contentParts: [{ type: 'explanation', header: 'Step', content: 'Text.' }] });
const course = (title, lessons) => ({ topic: title, title, autoWrite: false, modules: [{ title: `${title} basics`, quiz, lessons: lessons.map(lesson) }] });

test('home shows what to do today', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const res = await request.post('/api/auth/register', { data: { name: 'Robin', email: `smoketest-pw-home-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  const headers = { Authorization: `Bearer ${token}` };
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  const top = async l => (await l.boundingBox()).y;

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^Welcome, Robin/ })).toBeVisible(); // nothing to do yet

  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [course('Docker Fundamentals', ['Layers', 'Volumes']), course('Korean Alphabet', ['Vowels'])] } });
  const plans = await (await request.get(`/api/users/${user.id}/plans`, { headers })).json();
  const docker = plans.find(p => p.title === 'Docker Fundamentals'), korean = plans.find(p => p.title === 'Korean Alphabet');

  // Without a plan: the course to continue, and one click to plan it.
  await page.reload();
  const current = page.getByRole('region', { name: 'Current plan' });
  const today = page.getByRole('region', { name: 'Today', exact: true });
  await expect(current).toBeVisible();
  await expect(today).toHaveCount(0);
  expect(await top(page.getByRole('region', { name: 'Your plans' }))).toBeLessThan(await top(page.getByText(/study activity/i).first()));
  await page.screenshot({ path: info.outputPath('unplanned.png') });
  await page.getByRole('button', { name: 'Plan this course' }).click();
  await expect(today.getByText('0 of 30 min done')).toBeVisible();
  await expect(current).toHaveCount(0);
  const planned = (await (await request.get('/api/planner', { headers })).json()).courses.map(c => c.id);
  expect(planned).toHaveLength(1);

  // The same list as the planner's.
  await request.delete(`/api/planner/courses/${planned[0]}`, { headers });
  await request.put(`/api/planner/courses/${docker.id}`, { headers, data: { targetDate: '' } });
  await page.reload();
  await expect(today.getByText('Layers')).toBeVisible();
  const list = await today.getByRole('listitem').allInnerTexts();
  await page.goto('/planner');
  const there = page.getByRole('region', { name: /^Today/ });
  await expect(there.getByText('Layers')).toBeVisible();
  expect(await there.getByRole('listitem').allInnerTexts()).toEqual(list);

  // Start opens the lesson; finishing it finishes the day.
  await page.goto('/');
  await today.getByRole('link', { name: 'Start Layers' }).click();
  await expect(page).toHaveURL(new RegExp(`/lessons/${docker.modules[0].lessons[0].id}$`));
  await request.post(`/api/plans/${docker.id}/lessons/${docker.modules[0].lessons[0].id}/complete`, { headers });
  await page.goto('/');
  await expect(today.getByText('Done for today')).toBeVisible();
  await expect(today.locator('[data-done="true"]')).toHaveText(/Layers/);
  await expect(current).toHaveCount(0);

  // A course opened last that isn't planned can still be continued from here.
  await page.goto(`/plans/${korean.id}/lessons/${korean.modules[0].lessons[0].id}`);
  await expect(page.getByRole('heading', { name: 'Vowels', exact: true }).first()).toBeVisible();
  await page.goto('/');
  await expect(current.getByText('Vowels')).toBeVisible();
  await expect(today).toBeVisible();
  const wide = await page.locator('.page').evaluate(e => { const right = e.getBoundingClientRect().right; return [...e.querySelectorAll('section, li, button, p')].filter(x => !x.closest('.overflow-x-auto') && x.getBoundingClientRect().right > right + 1).length; });
  expect(wide).toBe(0);
  await page.screenshot({ path: info.outputPath('planned.png') });

  // If the plan can't be had, Home is as it is without one.
  const view = await page.context().browser().newContext({ serviceWorkers: 'block' });
  const other = await view.newPage();
  await other.addInitScript(t => localStorage.setItem('authToken', t), token);
  await other.route('**/api/planner', r => r.fulfill({ status: 500, json: { message: 'no' } }));
  await other.goto(new URL('/', page.url()).href);
  await expect(other.getByRole('region', { name: 'Current plan' })).toBeVisible();
  await view.close();
  expect(errors).toEqual([]);
});
