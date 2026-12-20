import { expect, test } from '@playwright/test';

async function login(page, role = 'LEARNER') {
  page.on('pageerror', error => { throw error; });
  const response = await page.request.post('/api/auth/login', { data: {
    email: process.env['LWA_' + role + '_EMAIL'], password: process.env['LWA_' + role + '_PASSWORD'],
  } });
  expect(response.ok()).toBeTruthy();
  const { token, user } = await response.json();
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  const headers = { Authorization: 'Bearer ' + token };
  const call = async (method, path, data) => {
    const r = await page.request.fetch(path, { method, data, headers });
    expect(r.ok(), path + ' ' + r.status()).toBeTruthy();
    return r;
  };
  const get = async path => (await call('GET', path)).json();
  const plans = () => get('/api/users/' + user.id + '/plans');
  return { call, get, plans, user, headers };
}

async function capture(page, info, name) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
}
const button = (page, name) => page.getByRole('button', { name, exact: true });

test('learning tools: preview, edit and publish an ordered course', async ({ page }, info) => {
  test.setTimeout(60000);
  const { headers, plans, call } = await login(page);
  const title = 'Growing an orchard · ' + info.project.name;
  expect((await page.request.post('/api/jobs', { headers, data: {
    kind: 'plan', topic: 'Gardening', outline: { title, modules: [] },
  } })).status()).toBe(400);
  const before = await plans();
  await page.goto('/start?topic=Fruit%20trees');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /next/i }).click();
  await button(page, 'Write my own outline').click();
  await expect(page.getByLabel('Module 1 title')).toHaveValue('');
  await button(page, 'Discard outline').click();
  await button(page, 'Preview with AI').click();
  await expect(page.getByLabel('Course title')).toBeVisible({ timeout: 15000 });
  expect(await plans()).toHaveLength(before.length);
  await page.getByLabel('Course title').fill(title);
  await page.getByLabel('Module 1 title').fill('Pruning and training');
  await page.getByLabel('Module 1 description').fill('Choose which branches to keep in the first season.');
  await button(page, 'Add module').click();
  await page.getByLabel('Module 2 title').fill('Choosing a site');
  await page.getByLabel('Module 2 description').fill('Check sunlight, soil and drainage before planting.');
  await button(page, 'Move module 2 up').click();
  await expect(page.getByLabel('Module 1 title')).toHaveValue('Choosing a site');
  await page.getByRole('region', { name: 'Curriculum editor' }).evaluate(e => e.scrollIntoView({ block: 'center' }));
  await capture(page, info, 'creator');
  await page.getByRole('button', { name: /create my course/i }).click();
  await expect(page).toHaveURL(/\/plans\/[^/]+$/, { timeout: 30000 });
  const created = (await plans()).find(p => p.title === title);
  expect(created.modules.map(m => m.title)).toEqual(['Choosing a site', 'Pruning and training']);
  expect(created.modules[0].lessons.length).toBeGreaterThan(0);
  await call('DELETE', '/api/plans/' + created.id);
});

test('learning tools: adaptive practice and private, optional tutor memory', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(65000);
  const { user, plans, call, get, headers } = await login(page);
  expect((await page.request.get('/api/admin/insights', { headers })).status()).toBe(403);
  const title = 'Plant care ' + info.project.name;
  const quiz = [1, 2, 3].map(i => ({
    question: 'What should you check before watering tree ' + i + '?',
    options: ['Soil moisture', 'Leaf count', 'Trunk height', 'Branch length'],
    correctOptionIndex: 0, explanation: 'Roots need both water and air.',
  }));
  await call('POST', '/api/users/' + user.id + '/import', { plans: [{ topic: 'Gardening', title, autoWrite: false,
    modules: [{ title: 'Progress probe module', quiz, lessons: [{ title: 'Watering', concepts: ['Soil'],
      contentParts: [{ type: 'explanation', content: 'Check soil moisture.' }] }] }] }] });
  const plan = (await plans()).find(p => p.title === title);
  const mod = plan.modules[0];
  const course = '/api/plans/' + plan.id;
  const memory = '/api/tutor/memory';
  const chat = async planId => (await call('POST', '/api/ai/chat', {
    planId, messages: [{ role: 'user', text: 'CHECK-LEARNING-MEMORY' }],
  })).text();
  try {
    await call('POST', course + '/lessons/' + mod.lessons[0].id + '/complete');
    await call('POST', course + '/modules/' + mod.id + '/quiz/result', { answers: [1, 1, 1] });
    await page.goto('/review?weak=1&adaptive=1&module=' + mod.id);
    await expect(page.getByRole('heading', { name: 'Adaptive practice' })).toBeVisible();
    await page.getByRole('button', { name: /Leaf count/ }).click();
    await button(page, 'Next').click();
    await expect(page.getByText(/Practice the same module/)).toBeVisible();
    await capture(page, info, 'adaptive');

    await page.goto('/tutor');
    await button(page, 'Tutor memory').click();
    const toggle = page.getByRole('switch', { name: 'Use my memory' });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await page.getByLabel('Learning goal', { exact: true }).fill('Grow a small fruit garden.');
    await page.getByLabel('Teaching preferences').fill('Use orchard examples');
    await page.getByLabel('Remember for next time').fill('I need more practice with soil drainage.');
    await page.getByRole('switch', { name: 'Use current course progress' }).click();
    await capture(page, info, 'memory');
    await button(page, 'Save memory').click();
    await expect(toggle).toHaveCount(0);
    await page.reload();
    await button(page, 'Tutor memory').click();
    await expect(toggle).toBeChecked();
    await expect(page.getByLabel('Teaching preferences')).toHaveValue('Use orchard examples');
    const staff = await browser.newContext({ baseURL });
    try {
      const other = await login(await staff.newPage(), 'ADMIN');
      expect((await other.get(memory)).preferences).toBe('');
      const report = await other.get('/api/admin/insights?days=7');
      expect(report.daily.some(d => d.lessons > 0)).toBe(true);
      expect(report.weak).toBeGreaterThanOrEqual(3);
    } finally { await staff.close(); }
    expect(await chat(plan.id)).toBe('Memory applied plus progress');
    expect(await chat()).toBe('Memory applied without progress');
    await page.getByRole('switch', { name: 'Use current course progress' }).click();
    await button(page, 'Save memory').click();
    await expect(toggle).toHaveCount(0);
    expect(await chat(plan.id)).toBe('Memory applied without progress');
    await button(page, 'Tutor memory').click();
    await toggle.click();
    await button(page, 'Save memory').click();
    await expect(toggle).toHaveCount(0);
    expect(await chat(plan.id)).toBe('No memory without progress');
    await button(page, 'Tutor memory').click();
    await button(page, 'Forget').click();
    await button(page, 'Delete memory').click();
    await expect(toggle).toHaveCount(0);
    expect((await get(memory)).notes).toBe('');
  } finally {
    await call('DELETE', memory);
    await call('DELETE', course);
  }
});

test('learning tools: staff reports, service checks and CSV', async ({ page }, info) => {
  const { get } = await login(page, 'ADMIN');
  const report = await get('/api/admin/insights?days=7');
  expect(report.daily).toHaveLength(7);
  await page.goto('/admin?tab=insights');
  await expect(page.getByRole('region', { name: 'Service checks' })).toBeVisible({ timeout: 15000 });
  const bars = page.getByRole('group', { name: 'Daily values' }).getByRole('button');
  await expect(bars).toHaveCount(7);
  await page.getByRole('combobox', { name: 'Reporting period' }).click();
  await page.getByRole('option', { name: 'Last 30 days' }).click();
  await expect(bars).toHaveCount(30);
  await page.getByRole('combobox', { name: 'Chart metric' }).click();
  await page.getByRole('option', { name: 'Lessons completed' }).click();
  await bars.first().click();
  await expect(bars.first()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('region', { name: 'Learning trends' }).evaluate(e => e.scrollIntoView({ block: 'center' }));
  await capture(page, info, 'admin');
  const download = page.waitForEvent('download');
  await button(page, 'Export CSV').click();
  const stream = await (await download).createReadStream();
  let csv = '';
  for await (const chunk of stream) csv += chunk;
  expect(csv.trim().split('\n')).toHaveLength(31);
  expect(csv).toContain('Review answers,Correct reviews');
});
