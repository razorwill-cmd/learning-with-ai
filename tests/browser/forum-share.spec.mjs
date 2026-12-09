import { expect, test } from '@playwright/test';

// A course shared in the Forum is copied to whoever takes it: the lessons already written, no AI build, and the copy
// starts locked like any new course. Uses the admin and learner tests/browser/run.sh signs up (sign-ups are limited)
// and deletes the courses it makes, so later specs still see a learner with no course.
const SHARE_POST = 'static-share-plan-post';

// One API client per person: the session cookie a sign-in sets would win over another person's token.
const signIn = async (playwright, baseURL, email, password) => {
  const api = await playwright.request.newContext({ baseURL });
  const res = await api.post('/api/auth/login', { data: { email, password } });
  expect(res.ok(), `sign-in as ${email}`).toBeTruthy();
  const { token, user } = await res.json();
  return { api, token, user };
};

test('a course shared in the Forum is copied, not rebuilt', async ({ page, browser, playwright, baseURL }) => {
  const env = process.env;
  expect(env.LWA_ADMIN_EMAIL && env.LWA_LEARNER_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const admin = await signIn(playwright, baseURL, env.LWA_ADMIN_EMAIL, env.LWA_ADMIN_PASSWORD);
  const learner = await signIn(playwright, baseURL, env.LWA_LEARNER_EMAIL, env.LWA_LEARNER_PASSWORD);
  const run = Date.now();
  const title = `PW ${run} Shared course`;
  const lessons = n => [{ title: `Lesson ${n}`, concepts: ['A'], contentParts: [{ type: 'explanation', header: 'Step', content: `Written once ${run} ${n}.` }] }];
  const mine = async who => (await (await who.api.get(`/api/users/${who.user.id}/plans`)).json()).filter(p => p.title === title);
  const adminView = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  try {
    const imported = await admin.api.post(`/api/users/${admin.user.id}/import`, { data: { plans: [{ topic: `Topic ${run}`, title, autoWrite: false, modules: [{ title: 'One', lessons: lessons(1) }, { title: 'Two', lessons: lessons(2) }] }] } });
    expect(imported.ok(), 'course imported').toBeTruthy();
    const [original] = await mine(admin);

    // The admin shares it through the Share a plan panel.
    const adminPage = await adminView.newPage();
    await adminPage.addInitScript(t => localStorage.setItem('authToken', t), admin.token);
    await adminPage.goto(`/forum/${SHARE_POST}`);
    await adminPage.locator('#plan-select').click();
    await adminPage.getByRole('option', { name: title }).click();
    // The sharer is told that sharing turns the course's Share link on, and how to stop copies.
    await expect(adminPage.getByText("Others can copy this course as it's written. Sharing turns on its Share link; turn that off from the course's Share link menu to stop copies.")).toBeVisible();
    await adminPage.getByRole('button', { name: 'Share course with community' }).click();
    await expect(adminPage.getByRole('heading', { name: title })).toBeVisible();
    // An older share, from before copies: a topic only.
    const old = await admin.api.post(`/api/forum/posts/${SHARE_POST}/comments`, { data: { content: '', sharedPlanTitle: `PW ${run} Old share`, sharedPlanDescription: 'Shared before copies.', sharedPlanTopic: `Old topic ${run}` } });
    expect(old.status(), 'older share').toBe(201);

    // The learner copies it: no AI build (that would go to /start), the lessons as written, module Two locked.
    await page.addInitScript(t => localStorage.setItem('authToken', t), learner.token);
    await page.goto(`/forum/${SHARE_POST}`);
    const shared = page.locator(`[data-shared-course="${title}"]`);
    await expect(page.locator(`[data-shared-course="PW ${run} Old share"]`).getByRole('button', { name: 'Build this plan' })).toBeVisible();
    await shared.getByRole('button', { name: 'Copy this course' }).click();
    await expect(page.getByText('Course copied to your library.')).toBeVisible();
    await expect(page).toHaveURL(/\/plans\/[^/]+$/);
    const [copy] = await mine(learner);
    expect(copy?.id, 'the learner has the copy').toBeTruthy();
    expect(copy.id).not.toBe(original.id);
    expect(page.url()).toContain(copy.id);
    await page.goto(`/plans/${copy.id}/lessons/${copy.modules[0].lessons[0].id}`);
    await expect(page.getByText(`Written once ${run} 1.`)).toBeVisible();
    await page.goto(`/plans/${copy.id}/lessons/${copy.modules[1].lessons[0].id}`);
    await expect(page.getByText('This lesson is locked')).toBeVisible();

    // Featured as Plan of the week, it is copied from the dashboard too (the learner has a course now, so the
    // everyday dashboard, where the card is).
    const replies = await (await learner.api.get(`/api/forum/posts/${SHARE_POST}/comments`)).json();
    const reply = replies.find(c => c.sharedPlanTitle === title && c.sharedAsCopy);
    expect(reply, 'the shared reply').toBeTruthy();
    expect((await admin.api.post('/api/admin/plan-of-the-week', { data: { commentId: reply.id } })).ok(), 'featured').toBeTruthy();
    await page.goto('/');
    const featured = page.locator('article', { has: page.getByRole('heading', { name: 'Plan of the week' }) });
    await expect(featured).toContainText(title);
    await featured.getByRole('button', { name: 'Copy this course' }).click();
    await expect(page.getByText('Course copied to your library.').first()).toBeVisible();
    await expect(page).toHaveURL(/\/plans\/[^/]+$/);
    expect((await mine(learner)).length, 'a second copy').toBe(2);

    // Share link off: the reply says so and offers the AI build instead.
    expect((await admin.api.delete(`/api/plans/${original.id}/share`)).status(), 'share link off').toBe(204);
    await page.goto(`/forum/${SHARE_POST}`);
    await expect(shared).toContainText('This course is no longer shared.');
    await expect(shared.getByRole('button', { name: 'Copy this course' })).toHaveCount(0);
    await shared.getByRole('button', { name: 'Build with AI from its topic' }).click();
    await expect(page).toHaveURL(/\/start/);
    // Share link on again: the reply can be copied again.
    expect((await admin.api.post(`/api/plans/${original.id}/share`)).status(), 'share link on').toBe(201);
    await page.goto(`/forum/${SHARE_POST}`);
    await expect(shared.getByRole('button', { name: 'Copy this course' })).toBeVisible();
  } finally {
    for (const p of await mine(learner)) await learner.api.delete(`/api/plans/${p.id}`);
    for (const p of await mine(admin)) await admin.api.delete(`/api/plans/${p.id}`);
    await adminView.close();
  }
  await admin.api.dispose();
  await learner.api.dispose();
  expect(errors).toEqual([]);
});
