import fs from 'node:fs';
import { expect, test } from '@playwright/test';

test('cohort analytics groups people, separates assignments, and refreshes progress', async ({ page, playwright, baseURL }, info) => {
  test.setTimeout(80000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const clients = [];
  const login = async (role, name) => {
    const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } });
    clients.push(api);
    const data = name ? { name, email: 'cohort-' + name.split(' ')[0] + '-' + Date.now() + '@example.invalid', password: 'Very-long-test-123!x' }
      : { email: process.env['LWA_' + role + '_EMAIL'], password: process.env['LWA_' + role + '_PASSWORD'] };
    const r = await api.post('/api/auth/' + (name ? 'register' : 'login'), { data });
    expect(r.ok()).toBeTruthy();
    return { api, ...(await r.json()) };
  };
  const staff = await login('ADMIN');
  const learner = await login('LEARNER');
  const alex = await login('', 'Alex Rivera');
  const robin = await login('', 'Robin Tan');
  const unassigned = await login('', 'Casey Lee');
  const run = info.project.name;
  const groups = '/api/admin/cohorts';
  const ids = [];
  const learners = [learner, alex, robin];
  const cohort = async data => {
    const res = await staff.api.post(groups, { data });
    expect(res.status()).toBe(201);
    const id = (await res.json()).id;
    ids.push(id);
    return id;
  };
  const course = 'Garden planning ' + run;
  const quiz = [{ question: 'What do roots need?', options: ['Air', 'Paint', 'Metal', 'Salt'], correctOptionIndex: 0, explanation: 'Roots need oxygen.' }];
  const lesson = { title: 'Roots', concepts: ['Air'], contentParts: [{ type: 'explanation', content: 'Roots need oxygen.' }] };
  let pkg, plan;
  try {
    for (const path of [groups, groups + '/activity']) expect((await learner.api.get(path)).status()).toBe(403);
    const user = '/api/users/' + staff.user.id;
    expect((await staff.api.post(user + '/import', { data: { plans: [{ title: course, topic: 'Plants', autoWrite: false,
      modules: [{ title: 'Soil and water', quiz, lessons: [lesson] }] }] } })).ok()).toBeTruthy();
    plan = (await (await staff.api.get(user + '/plans')).json()).find(p => p.title === course);
    const group = await cohort({ name: 'Evening workshop', planId: plan.id, memberIds: learners.map(l => l.user.id) });
    await cohort({ name: 'Winter session', planId: plan.id, memberIds: [learner.user.id, alex.user.id], dueAt: Date.now() - 86400000 });
    await cohort({ name: 'Next intake', planId: plan.id, memberIds: [] });
    const mod = plan.modules[0];
    const path = '/api/plans/' + plan.id;
    const answer = async (who, option) => expect((await who.api.post(path + '/modules/' + mod.id + '/quiz/result', { data: { answers: [option] } })).ok()).toBeTruthy();
    for (const who of [learner, alex]) {
      expect((await who.api.post(path + '/lessons/' + mod.lessons[0].id + '/complete')).ok()).toBeTruthy();
      await answer(who, who === alex ? 0 : 1);
    }
    const upload = await staff.api.post('/api/admin/scorm/upload', { headers: { 'Content-Type': 'application/zip', 'X-File-Name': 'Plant-care.zip' }, data: fs.readFileSync('reader/tests/small.zip') });
    expect(upload.status()).toBe(201);
    pkg = (await upload.json()).id;
    const scorm = await cohort({ name: 'Independent study', scormPackageId: pkg, memberIds: [learner.user.id, robin.user.id] });
    for (const who of [learner, robin]) {
      const cmi = { 'cmi.core.lesson_status': 'incomplete' };
      if (who === learner) cmi['cmi.progress_measure'] = '0.42';
      expect((await who.api.put('/api/scorm/' + pkg + '/cmi', { data: { cmi } })).ok()).toBeTruthy();
    }
    const response = await staff.api.get(groups);
    expect(response.ok()).toBeTruthy();
    const list = await response.json();
    const member = (id, who) => list.find(c => c.id === id).members.find(m => m.userId === who.user.id);
    expect(member(group, learner)).toMatchObject({ percent: 90, needsRetry: true, avgScore: 0, lessonsDone: 1, status: 'in_progress' });
    expect(member(group, alex)).toMatchObject({ percent: 100, status: 'completed' });
    expect(member(group, robin)).toMatchObject({ percent: 0, avgScore: null, status: 'not_started' });
    expect(member(scorm, learner).percent).toBe(42);
    expect(member(scorm, robin).percent).toBeNull();
    const activity = await (await staff.api.get(groups + '/activity')).json();
    expect(activity.find(r => r.id === learner.user.id).lessons).toBeGreaterThan(0);
    await page.addInitScript(t => localStorage.setItem('authToken', t), staff.token);
    await page.goto('/admin?tab=insights');
    await page.getByRole('link', { name: 'Cohort analytics' }).click();
    const panel = page.getByRole('region', { name: 'Cohort analytics' });
    const button = name => panel.getByRole('button', { name });
    const search = panel.getByRole('searchbox');
    const row = button(/View progress for Test Learner/);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('0/3 done');
    await expect(row).toContainText('90% · Winter session');
    await expect(row).toContainText('1 overdue');
    await expect(button(/All complete [1-9]/)).toBeVisible();
    await panel.locator('summary').click();
    await panel.evaluate(el => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: info.outputPath('cohorts.png'), animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await button(/Needs retry 1/).click();
    await expect(button(/View progress for/)).toHaveCount(1);
    await row.click();
    const dialog = page.getByRole('dialog', { name: 'Learner progress' });
    await expect(dialog.getByRole('article')).toHaveCount(3);
    await expect(dialog).toContainText('Retry quiz · Soil and water');
    await expect(dialog).toContainText('42%');
    await expect(dialog).toContainText('All learning');
    await page.screenshot({ path: info.outputPath('learner.png'), animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Back to learners' }).click();
    const download = page.waitForEvent('download');
    await button('Export learners').click();
    const stream = await (await download).createReadStream();
    let csv = '';
    for await (const chunk of stream) csv += chunk;
    expect(csv.trim().split('\n')).toHaveLength(4);
    expect(csv).not.toContain(alex.user.email);
    await button(/Evening workshop/).click();
    await expect(button(/View progress for/)).toHaveCount(3);
    await expect(row).toContainText('0/1 done');
    await button(/Next intake/).click();
    await expect(panel.getByText('No learners in this selection.')).toBeVisible();
    await button('Clear filters').click();
    await search.fill(unassigned.user.email);
    await expect(button(/View progress for/)).toHaveCount(1);
    await expect(button(/View progress for/)).toContainText('Unassigned');
    await search.fill(learner.user.email);
    await answer(learner, 0);
    await button('Refresh report').click();
    await expect(row).toContainText('2/3 done');
    await expect(button(/Overdue 0/)).toBeVisible();
    await page.route('**/api/admin/cohorts/activity', route => route.fulfill({ status: 503, json: { message: 'Unavailable' } }));
    await button('Refresh report').click();
    await expect(panel.getByRole('alert')).toContainText('Account activity unavailable');
    await expect(row).toContainText('2/3 done');
    expect(errors).toEqual([]);
  } finally {
    for (const id of ids) await staff.api.delete(groups + '/' + id);
    if (plan) await staff.api.delete('/api/plans/' + plan.id);
    if (pkg) await staff.api.delete('/api/admin/scorm/' + pkg);
    for (const who of [alex, robin, unassigned]) await staff.api.delete('/api/admin/users/' + who.user.id);
    for (const api of clients) await api.dispose();
  }
});
