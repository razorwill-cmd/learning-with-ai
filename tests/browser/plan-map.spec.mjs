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
  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [{ topic: 'i want to learn about AI', title: 'Building and Training AI Models From Scratch', autoWrite: false, modules: names.map(title => ({ title, lessons })) }] } });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  const [plan] = await (await request.get(`/api/users/${user.id}/plans`, { headers })).json();
  await page.goto(`/plans/${plan.id}`);
  await expect(page.getByRole('heading', { name: plan.title })).toBeVisible();
  await expect(page.getByText(plan.topic, { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Map' }).click();
  if ((page.viewportSize()?.width ?? 0) >= 768) await expect.poll(async () => page.locator('[data-map-label]').evaluateAll(els => els.filter(e => getComputedStyle(e).visibility === 'visible').length)).toBeGreaterThan(3);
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
  await page.screenshot({ path: info.outputPath('plan-map.png') });
  expect(errors).toEqual([]);
});
