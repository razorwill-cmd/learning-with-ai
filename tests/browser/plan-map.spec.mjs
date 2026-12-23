/* global document, getComputedStyle, localStorage */
import { expect, test } from '@playwright/test';

// The plan page's map with many long module names: names never overlap each other or a stop.
// The plan page shows the course title, never the words first typed to ask for it.
test('map names do not overlap', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const reg = await request.post('/api/auth/register', { data: { name: 'Sam', email: `smoketest-pw-map-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { token, user } = await reg.json();
  const headers = { Authorization: `Bearer ${token}` };
  const names = ['What Is an AI Model? The Big Picture', 'Setting Up Your Workspace', 'Just Enough Python and Math', 'Data: The Fuel for Every Model',
    'Your First Model: Linear Regression From Scratch', 'How Models Learn: Gradient Descent and Training Loops', 'Evaluating Models: Overfitting, Underfitting and Metrics',
    'Classification and Neural Networks Basics', 'Building and Training a Neural Network With a Framework', 'Improving Your Model: Tuning and Regularization',
    'Advanced Architectures: CNNs, Sequence Models and Transformers', 'Capstone: Build, Train, and Share Your Own Model'];
  const lessons = [{ title: 'Lesson 1', concepts: ['A'], contentParts: [{ type: 'explanation', header: 'Step', content: 'Text.' }] }];
  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [{ topic: 'i want to learn about AI', title: 'Building and Training AI Models From Scratch', autoWrite: false, modules: names.map((title, i) => ({ title, lessons: lessons.map(l => ({ ...l, completed: i < 3 })),
      quizPassed: i < 3, quizScore: i < 3 ? 90 : undefined, quiz: [{ question: 'Q?', options: ['a','b','c','d'], correctOptionIndex: 0, explanation: 'Yes.' }] })) }] } });
  await page.addInitScript(t => {
    localStorage.setItem('authToken', t);
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
  }, token);
  const [plan] = await (await request.get(`/api/users/${user.id}/plans`, { headers })).json();
  await page.goto(`/plans/${plan.id}`);
  await expect(page.getByRole('heading', { name: plan.title })).toBeVisible();
  await expect(page.getByText(plan.topic, { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Map' }).click();
  const map = page.getByRole('region', { name: 'Course map' });
  await expect(map.locator('[data-map-label]')).toHaveCount(names.length);
  await expect(map).toContainText('3 of 12 modules passed');
  await expect(map.locator('[aria-current=step]')).toHaveAccessibleName(/Module 4:/);
  await page.evaluate(() => document.fonts.ready);
  const boxes = await page.evaluate(() => {
    const vis = [...document.querySelectorAll('[data-map-label]')].filter(e => getComputedStyle(e).visibility === 'visible' && e.offsetWidth);
    const stops = [...document.querySelectorAll('button[aria-label^="Module "] > span.h-11')];
    const r = e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
    return { labels: vis.map(r), stops: stops.map(r) };
  });
  const overlap = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  for (let i = 0; i < boxes.labels.length; i++) {
    for (let j = i + 1; j < boxes.labels.length; j++) expect(overlap(boxes.labels[i], boxes.labels[j]), `names ${i} and ${j} overlap`).toBe(false);
    for (const s of boxes.stops) expect(overlap(boxes.labels[i], s), `name ${i} covers a stop`).toBe(false);
  }
  const { width } = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await map.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await page.screenshot({ path: info.outputPath('plan-map.png'), animations: 'disabled' });
  await map.getByRole('button', { name: 'Find current module' }).click();
  const current = map.locator('[aria-current=step]');
  await expect(current).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(map.getByRole('button', { name: /^Module 5:/ })).toBeFocused();
  await page.keyboard.press('End');
  await expect(map.getByRole('button', { name: /^Module 12:/ })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(map.getByRole('button', { name: /^Module 1:/ })).toBeFocused();
  await page.getByRole('main').getByRole('link', { name: 'Knowledge map' }).click();
  await expect(page).toHaveURL(new RegExp('/knowledge-map\\?course=' + plan.id));
  await expect(page.locator('[data-module-box]')).toHaveCount(names.length);
  await page.getByRole('link', { name: 'Course map', exact: true }).click();
  await expect(current).toBeVisible();
  await current.click();
  await expect(page.getByRole('tab', { name: 'Outline' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.course-module[data-current=true] button').first()).toBeFocused();
  expect(errors).toEqual([]);
});
