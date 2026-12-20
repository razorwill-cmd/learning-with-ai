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

test('a course shared in the Forum is copied, not rebuilt', async ({ page, browser, playwright, baseURL }, info) => {
  test.setTimeout(75000);
  const env = process.env;
  expect(env.LWA_ADMIN_EMAIL && env.LWA_LEARNER_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const admin = await signIn(playwright, baseURL, env.LWA_ADMIN_EMAIL, env.LWA_ADMIN_PASSWORD);
  const learner = await signIn(playwright, baseURL, env.LWA_LEARNER_EMAIL, env.LWA_LEARNER_PASSWORD);
  const run = Date.now();
  const title = ({ desktop: 'A field guide to the night sky', laptop: 'Introduction to astronomy', phone: 'Finding the North Star' })[info.project.name];
  const topic = 'Practical astronomy for beginners';
  const select = async (p, name, choice) => {
    await p.getByRole('combobox', { name, exact: true }).click();
    await p.getByRole('option', { name: choice, exact: true }).click();
  };
  const lessons = n => [{ title: `Lesson ${n}`, concepts: ['A'], contentParts: [{ type: 'explanation', header: 'Step', content: `Written once ${run} ${n}.` }] }];
  const mine = async who => (await (await who.api.get(`/api/users/${who.user.id}/plans`)).json()).filter(p => p.title === title);
  const adminView = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  try {
    const imported = await admin.api.post(`/api/users/${admin.user.id}/import`, { data: { plans: [{ topic, title, autoWrite: false, modules: [{ title: 'Star charts', lessons: lessons(1) }, { title: 'Constellations', lessons: lessons(2) }] }] } });
    expect(imported.ok(), 'course imported').toBeTruthy();
    const [original] = await mine(admin);

    // The admin shares it through the Share a plan panel.
    const adminPage = await adminView.newPage();
    await adminPage.addInitScript(t => localStorage.setItem('authToken', t), admin.token);
    await adminPage.goto(`/forum/${SHARE_POST}`);
    await adminPage.locator('#plan-select').click();
    await adminPage.getByRole('option', { name: title }).click();
    await expect(adminPage.getByText(/Sharing turns on a public Share link/)).toBeVisible();
    await expect(adminPage.getByLabel('Course summary')).toHaveValue(/Star charts/);
    await select(adminPage, 'What to share', 'Topic only');
    await expect(adminPage.getByLabel('Course summary')).toHaveCount(0);
    await adminPage.getByLabel(/Why recommend it/).fill('Great for a clear evening.');
    const topicPost = adminPage.waitForResponse(r => r.url().endsWith('/comments') && r.request().method() === 'POST');
    await adminPage.getByRole('button', { name: 'Share topic with community' }).click();
    const suggestion = await (await topicPost).json();
    expect(suggestion.sharedAsCopy).toBe(false);
    expect(suggestion.sharedPlanDescription).toBeFalsy();
    expect((await (await admin.api.get(`/api/plans/${original.id}/share`)).json()).share).toBeNull();
    const cards = p => p.locator(`[data-shared-course="${title}"]`);
    await expect(cards(adminPage).getByRole('button', { name: 'Build this plan' })).toBeVisible();
    await adminPage.locator('#plan-select').click();
    await adminPage.getByRole('option', { name: title }).click();
    await adminPage.route('**/api/ai/summary', route => route.fulfill({ json: { description: 'Draft about star charts' } }));
    await adminPage.getByRole('button', { name: 'Draft with AI' }).click();
    await expect(adminPage.getByLabel('Course summary')).toHaveValue('Draft about star charts');
    await adminPage.getByLabel('Course summary').fill('Learn to read a star chart and identify constellations in two lessons.');
    await adminPage.getByLabel(/Why recommend it/).fill('Try the first lesson outdoors with a friend.');
    await adminPage.getByRole('button', { name: 'Share course with community' }).click();
    const copyCard = p => cards(p).filter({ hasText: 'Try the first lesson' });
    const mineCard = copyCard(adminPage);
    await expect(mineCard.getByRole('heading', { name: title })).toBeVisible();
    await mineCard.getByRole('button', { name: 'Feature', exact: true }).click();
    await expect(mineCard).toContainText('Plan of the week');
    await mineCard.getByRole('button', { name: 'Remove feature' }).click();
    await expect(mineCard).not.toContainText('Plan of the week');
    await mineCard.getByRole('button', { name: 'Feature', exact: true }).click();
    await expect(mineCard).toContainText('Plan of the week');
    const adminUrl = '/api/admin/plan-of-the-week';
    expect((await learner.api.post(adminUrl, { data: { commentId: suggestion.id } })).status()).toBe(403);
    expect((await admin.api.post(adminUrl, { data: { commentId: 'missing' } })).status()).toBe(404);
    const pinned = await (await learner.api.get('/api/forum/plan-of-the-week')).json();
    expect(pinned.sharedPlanTitle).toBe(title);
    expect(pinned.sharedPlanToken).toBeTruthy();
    // An older share, from before copies: a topic only.
    const old = await admin.api.post(`/api/forum/posts/${SHARE_POST}/comments`, { data: { content: '', sharedPlanTitle: `PW ${run} Old share`, sharedPlanDescription: 'Shared before copies.', sharedPlanTopic: `Old topic ${run}` } });
    expect(old.status(), 'older share').toBe(201);

    // The learner copies it: no AI build (that would go to /start), the lessons as written, module Two locked.
    await page.addInitScript(t => localStorage.setItem('authToken', t), learner.token);
    await page.goto(`/forum/${SHARE_POST}`);
    const shared = copyCard(page);
    await expect(shared).toContainText('Plan of the week');
    await expect(shared.getByRole('button', { name: 'Remove feature' })).toHaveCount(0);
    await page.evaluate(width => {
      document.documentElement.dataset.theme = width > 1500 ? 'dark' : width < 800 ? 'mixed' : 'light';
      document.documentElement.dataset.accent = width > 1500 ? 'teal' : width < 800 ? 'purple' : 'blue';
      document.querySelector('.page').scrollTop = 0;
    }, page.viewportSize().width);
    expect(await page.locator('.page').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('gallery.png') });
    await select(page, 'Filter shared plans', 'Ready to copy');
    await page.getByRole('searchbox', { name: 'Search shared plans' }).fill('FRIEND astronomy');
    await expect(cards(page)).toHaveCount(1);
    await page.getByRole('button', { name: 'My shares' }).click();
    await expect(page.getByText('No plans match your filters.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await shared.getByRole('button', { name: 'Copy post link' }).click();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toBe(baseURL + '/forum/' + SHARE_POST + '#' + pinned.id);
    await shared.getByRole('link', { name: 'Preview course' }).click();
    await expect(page).toHaveURL(/\/shared\//);
    await expect(page.getByRole('heading', { name: /Star charts/ })).toBeVisible();
    await page.goto(url);
    await expect(shared).toBeInViewport();
    await shared.getByRole('button', { name: 'Upvote' }).click();
    await expect(shared.getByRole('button', { name: 'Upvote' })).toHaveAttribute('aria-pressed', 'true');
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
    await expect(shared.getByRole('link', { name: 'Preview course' })).toHaveCount(0);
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
