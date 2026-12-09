import fs from 'node:fs';
import { expect, test } from '@playwright/test';

// SCORM courses have a page of their own (/scorm-courses): what needs doing comes first, and the sidebar link counts
// what a class assigned that isn't done yet. Uses the admin and learner tests/browser/run.sh signs up (sign-ups are
// limited, so not one per screen size). Each run uploads its own courses and deletes them again.
const DAY = 24 * 60 * 60 * 1000;

// One API client per person: the session cookie a sign-in sets would win over another person's token.
const signIn = async (playwright, baseURL, email, password) => {
  const api = await playwright.request.newContext({ baseURL });
  const res = await api.post('/api/auth/login', { data: { email, password } });
  expect(res.ok(), `sign-in as ${email}`).toBeTruthy();
  const { token, user } = await res.json();
  return { api, token, user };
};

test('SCORM courses have a page of their own', async ({ page, browser, playwright, baseURL }, info) => {
  const env = process.env;
  expect(env.LWA_ADMIN_EMAIL && env.LWA_LEARNER_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const { width } = page.viewportSize();
  const admin = await signIn(playwright, baseURL, env.LWA_ADMIN_EMAIL, env.LWA_ADMIN_PASSWORD);
  const learner = await signIn(playwright, baseURL, env.LWA_LEARNER_EMAIL, env.LWA_LEARNER_PASSWORD);
  const zip = fs.readFileSync('reader/tests/small.zip'); // its manifest has no title, so the file name becomes it
  const run = Date.now();
  const ids = {};
  try {
    for (const k of ['Overdue', 'Soon', 'Later', 'NoDate', 'Free', 'Done']) {
      const res = await admin.api.post('/api/admin/scorm/upload', { headers: { 'Content-Type': 'application/zip', 'X-File-Name': `PW-${run}-${k}.zip` }, data: zip });
      expect(res.status(), `upload ${k}`).toBe(201);
      ids[k] = (await res.json()).id;
    }
    const now = Date.now();
    for (const [k, dueAt] of [['Overdue', now - 2 * DAY], ['Soon', now + 3 * DAY], ['Later', now + 30 * DAY], ['Done', now + 2 * DAY], ['NoDate', null]]) {
      const res = await admin.api.post('/api/admin/cohorts', { data: { name: `PW ${run} ${k} class`, scormPackageId: ids[k], dueAt, memberIds: [learner.user.id] } });
      expect(res.status(), `class for ${k}`).toBe(201);
    }
    const passed = await learner.api.put(`/api/scorm/${ids.Done}/cmi`, { data: { cmi: { 'cmi.core.lesson_status': 'passed', 'cmi.core.score.raw': '90' } } });
    expect(passed.ok(), 'Done saved as passed').toBeTruthy();
    await page.addInitScript(t => localStorage.setItem('authToken', t), learner.token);

    // The dashboard keeps only a line for what is due within a week (Overdue and Soon: Later is 30 days out, NoDate has
    // no date, Done is done), with a link to the page. The first-run dashboard while the learner has no course (the
    // first screen size; the test copy gives no sample course), then the everyday one once they have.
    const dueLine = async () => {
      await page.goto('/');
      const line = page.getByRole('region', { name: 'SCORM courses due soon' });
      await expect(line).toContainText('2 SCORM courses due soon · 1 overdue');
      await expect(page.getByRole('heading', { name: 'SCORM courses', exact: true })).toHaveCount(0); // the old list
      return line;
    };
    const plans = await (await learner.api.get(`/api/users/${learner.user.id}/plans`)).json();
    if (!plans.length) {
      await dueLine();
      await expect(page.getByRole('heading', { name: /What do you want to learn\?/ })).toBeVisible();
      const lessons = [{ title: 'Lesson 1', concepts: ['A'], contentParts: [{ type: 'explanation', header: 'Step', content: 'Text.' }] }];
      const res = await learner.api.post(`/api/users/${learner.user.id}/import`, { data: { plans: [{ topic: 'A course of my own', title: 'A course of my own', autoWrite: false, modules: [{ title: 'One', lessons }] }] } });
      expect(res.ok(), 'plan imported').toBeTruthy();
    }
    const line = await dueLine();
    await expect(page.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ })).toBeVisible();
    await line.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('dashboard.png') });
    await line.getByRole('link', { name: 'Open SCORM Courses' }).click();
    await expect(page).toHaveURL(/\/scorm-courses$/);

    // Arrive by the sidebar link (in the phone sheet on a phone), which counts what a class assigned and isn't done.
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const nav = page.getByRole('navigation', { name: 'Main' });
    if (width >= 1024) {
      await nav.getByRole('link', { name: 'SCORM Courses, 4 to do' }).click();
    } else {
      await page.getByRole('button', { name: 'Show or hide the menu' }).click();
      await nav.getByRole('link', { name: 'SCORM Courses, 4 to do' }).click();
    }
    await expect(page).toHaveURL(/\/scorm-courses$/);
    await expect(page.getByRole('heading', { name: 'SCORM Courses', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle('SCORM Courses · Learning with AI');
    await expect(page.getByText('Interactive SCORM 1.2 & 2004 modules assigned by your admin')).toBeVisible();
    await expect(page.locator(`[data-scorm-title="PW ${run} Done"]`)).toBeVisible();
    const titles = await page.locator('[data-scorm-title]').evaluateAll((els, prefix) => els.map(e => e.dataset.scormTitle).filter(t => t.startsWith(prefix)), `PW ${run} `);
    expect(titles.slice(0, 3)).toEqual([`PW ${run} Overdue`, `PW ${run} Soon`, `PW ${run} Later`]);
    expect(new Set(titles.slice(3, 5))).toEqual(new Set([`PW ${run} NoDate`, `PW ${run} Free`]));
    expect(titles[5]).toBe(`PW ${run} Done`);
    await expect(page.locator(`[data-scorm-title="PW ${run} Overdue"]`)).toContainText('Overdue (');
    await expect(page.locator(`[data-scorm-title="PW ${run} Done"]`)).toContainText('90%');

    // A class assigned while the page is open: the toast says where to find the course (not "your Dashboard"), and the
    // sidebar count goes up. An admin's reminder says the same.
    const freeClass = await admin.api.post('/api/admin/cohorts', { data: { name: `PW ${run} Free class`, scormPackageId: ids.Free, dueAt: null, memberIds: [learner.user.id] } });
    expect(freeClass.status(), 'class for Free').toBe(201);
    await expect(page.getByText(`"PW ${run} Free" is ready in SCORM Courses.`)).toBeVisible();
    if (width >= 1024) await expect(nav.getByRole('link', { name: 'SCORM Courses, 5 to do' })).toBeVisible();
    const nudge = await admin.api.post(`/api/admin/scorm/${ids.Overdue}/nudge`, { data: { userId: learner.user.id } });
    expect((await nudge.json()).sent, 'reminder sent').toBe(1);
    const threads = await (await learner.api.get('/api/inbox/threads')).json();
    const reminder = threads.find(t => t.subject === `Reminder: PW ${run} Overdue`);
    expect(reminder?.snippet).toContain('in SCORM Courses');
    expect(reminder?.snippet).not.toContain('Dashboard');

    await page.locator(`[data-scorm-title="PW ${run} Free"] button`).click(); // opens the player
    await page.getByRole('button', { name: /Exit/ }).click(); // and back to the page
    await expect(page.getByRole('heading', { name: 'SCORM Courses', level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('scorm-courses.png'), fullPage: true });
  } finally {
    for (const id of Object.values(ids)) await admin.api.delete(`/api/admin/scorm/${id}`);
  }

  // A list that never loaded is not an empty one: the page says so and can try again.
  const scormList = /\/api\/scorm(\?|$)/;
  await page.route(scormList, r => r.abort());
  await page.reload();
  await expect(page.getByText("Couldn't load your SCORM courses.")).toBeVisible();
  await expect(page.getByText('No SCORM courses yet.')).toHaveCount(0);
  await page.unroute(scormList);
  await page.getByRole('button', { name: 'Try again' }).click();

  // With no SCORM courses at all (this copy has no others): the page says so, and the sidebar has no link.
  await expect(page.getByText('No SCORM courses yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Upload one in Admin' })).toHaveCount(0);
  if (width >= 1024) await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^SCORM Courses/ })).toHaveCount(0);
  await page.goto('/'); // and the dashboard has no due-soon line
  await expect(page.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'SCORM courses due soon' })).toHaveCount(0);
  const adminView = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  const adminPage = await adminView.newPage();
  await adminPage.addInitScript(t => localStorage.setItem('authToken', t), admin.token);
  await adminPage.goto('/scorm-courses');
  await expect(adminPage.getByRole('link', { name: 'Upload one in Admin' })).toHaveAttribute('href', '/admin');
  // The admin's own help says where learners find SCORM courses now.
  await adminPage.goto('/admin');
  await adminPage.getByRole('tab', { name: 'Gradebook & LMS' }).click();
  await adminPage.getByRole('radio', { name: 'SCORM 1.2 / 2004' }).click();
  await expect(adminPage.getByText(/Learners launch it from SCORM Courses/)).toBeVisible();
  await adminPage.getByRole('tab', { name: 'Cohorts' }).click();
  await adminPage.getByRole('button', { name: /How it works/ }).click();
  await expect(adminPage.getByText(/SCORM ones under SCORM Courses/)).toBeVisible();
  await adminView.close();
  await admin.api.dispose();
  await learner.api.dispose();
  expect(errors).toEqual([]);
});
