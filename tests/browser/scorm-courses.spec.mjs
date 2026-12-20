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
  test.setTimeout(60_000);
  const env = process.env;
  expect(env.LWA_ADMIN_EMAIL && env.LWA_LEARNER_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const { width } = page.viewportSize();
  const admin = await signIn(playwright, baseURL, env.LWA_ADMIN_EMAIL, env.LWA_ADMIN_PASSWORD);
  const learner = await signIn(playwright, baseURL, env.LWA_LEARNER_EMAIL, env.LWA_LEARNER_PASSWORD);
  const zip = fs.readFileSync('reader/tests/small.zip'); // its manifest has no title, so the file name becomes it
  // The 2004 fixture includes a decoy index and a launch URL with spaces, query and fragment.
  const zip2004 = fs.readFileSync('tests/browser/scorm-2004.zip');
  const run = Date.now();
  const ids = {};
  try {
    for (const k of ['Overdue', 'Soon', 'Later', 'NoDate', 'Free', 'Done']) {
      const res = await admin.api.post('/api/admin/scorm/upload', { headers: { 'Content-Type': 'application/zip', 'X-File-Name': `PW-${run}-${k}.zip` }, data: k === 'Soon' ? zip2004 : zip });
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
    await expect(page.getByText('Your class assignments and all available SCORM 1.2 and 2004 courses')).toBeVisible();
    await expect(page.locator(`[data-scorm-title="PW ${run} Done"]`)).toBeVisible();
    const titles = await page.locator('[data-scorm-title]').evaluateAll((els, prefix) => els.map(e => e.dataset.scormTitle).filter(t => t.startsWith(prefix)), `PW ${run} `);
    expect(titles.slice(0, 3)).toEqual([`PW ${run} Overdue`, `PW ${run} Soon`, `PW ${run} Later`]);
    expect(new Set(titles.slice(3, 5))).toEqual(new Set([`PW ${run} NoDate`, `PW ${run} Free`]));
    expect(titles[5]).toBe(`PW ${run} Done`);
    await expect(page.locator(`[data-scorm-title="PW ${run} Overdue"]`)).toContainText('Overdue (');
    await expect(page.locator(`[data-scorm-title="PW ${run} Done"]`)).toContainText('90%');

    const cards = page.locator('[data-scorm-title]');
    const overview = page.getByRole('region', { name: 'Course progress' });
    await expect(overview).toContainText('1 of 6');
    await overview.getByRole('button', { name: /Overdue/ }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('Overdue');
    await overview.getByRole('button', { name: /Due soon/ }).click();
    await expect(cards).toHaveCount(2);
    const search = page.getByRole('searchbox', { name: 'Search courses or cohorts' });
    await search.fill('  SOON class  ');
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('Soon');
    await search.fill('missing');
    await expect(page.getByText('No courses match these filters.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(cards).toHaveCount(6);
    const select = async (name, option) => {
      await page.getByRole('combobox', { name }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    };
    await select('Sort courses', 'Last saved');
    await expect(cards.first()).toContainText('Done');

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

    const free = page.locator(`[data-scorm-title="PW ${run} Free"] button`);
    const exit = page.getByRole('button', { name: 'Exit & Save', exact: true });
    const cmiUrl = `**/api/scorm/${ids.Free}/cmi`;
    await free.click();
    await expect(page.getByRole('dialog').locator('iframe')).toBeVisible();
    // Hold a real save open while the package updates its bookmark again and the user exits.
    let release;
    const held = new Promise(resolve => { release = resolve; });
    let writes = 0;
    await page.route(cmiUrl, async route => {
      if (route.request().method() === 'PUT' && ++writes === 1) await held;
      await route.continue();
    });
    try {
      await page.evaluate(() => {
        window.API.LMSSetValue('cmi.core.lesson_location', 'lesson-1');
        window.API.LMSCommit('');
      });
      await expect.poll(() => writes).toBe(1);
      await page.evaluate(() => {
        window.API.LMSSetValue('cmi.core.lesson_location', 'lesson-2');
        window.API.LMSSetValue('cmi.suspend_data', 'a'.repeat(12000) + 'end');
        window.API.LMSCommit('');
      });
      await exit.click();
      await expect(exit).toBeDisabled();
      expect(writes).toBe(1);
    } finally {
      release();
    }
    await expect(free).toContainText('Resume');
    expect(writes).toBe(2);
    await page.unroute(cmiUrl);
    await expect(cards.first()).toContainText('Free');
    await select('Filter courses', 'In progress');
    await expect(cards).toHaveCount(1);
    await free.click();
    await expect(page.getByRole('dialog').locator('iframe')).toBeVisible();
    expect(await page.evaluate(() => window.API.LMSGetValue('cmi.core.lesson_location'))).toBe('lesson-2');
    expect(await page.evaluate(() => window.API.LMSGetValue('cmi.suspend_data'))).toBe('a'.repeat(12000) + 'end');
    // A failed exit stays open. A retry saves the same state, including a zero score.
    await page.route(cmiUrl, r => r.fulfill({ status: 503, json: { message: 'Offline' } }));
    await page.evaluate(() => window.API.LMSSetValue('cmi.core.score.raw', '0'));
    await exit.click();
    await expect(page.getByRole('button', { name: 'Exit without saving' })).toBeVisible();
    await page.unroute(cmiUrl);
    await page.getByRole('button', { name: 'Retry save' }).click();
    await expect(page.getByRole('dialog').getByText('Saved', { exact: true })).toBeVisible();
    await exit.click();
    await expect(free).toContainText('0%');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await select('Sort courses', 'Priority');
    await expect(page.getByRole('heading', { name: 'SCORM Courses', level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath('scorm-courses.png'), fullPage: true });

    // The course itself calls SCORM 2004 through its parent. Both success and
    // completion are set, with a scaled score and no raw score.
    const soon = page.locator(`[data-scorm-title="PW ${run} Soon"] button`);
    await expect(soon).toContainText('SCORM 2004');
    await soon.click();
    const frame = page.getByRole('dialog').locator('iframe');
    await expect(frame).toHaveAttribute('src', /lesson%20one\.html\?mode=study&lang=en&_lwa=\d+#intro$/);
    await frame.contentFrame().getByRole('button', { name: 'Finish lesson' }).click();
    await expect(page.getByRole('dialog').getByText('Saved', { exact: true })).toBeVisible();
    await exit.click();
    await expect(soon).toContainText('Review');
    await expect(soon).toContainText('85%');
    await expect(overview).toContainText('2 of 6');
    await expect(overview.getByRole('button', { name: /Due soon/ })).toContainText('1');
    const tooLarge = await learner.api.put(`/api/scorm/${ids.Soon}/cmi`, { data: { cmi: { 'cmi.suspend_data': 'a'.repeat(66000) } } });
    expect(tooLarge.status()).toBe(400);
    const prior = await (await learner.api.get(`/api/scorm/${ids.Soon}/cmi`)).json();
    expect(prior.cmi['cmi.suspend_data']).toBeUndefined();
    expect(prior.status).toBe('passed');
    expect(prior.scoreRaw).toBe(85);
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
