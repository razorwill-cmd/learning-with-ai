import { expect, test } from '@playwright/test';

const register = async (request, tag) => {
  const email = `smoketest-pw-audit-${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.invalid`;
  const res = await request.post('/api/auth/register', {
    data: { name: `Audit ${tag}`, email, password: 'Long-pass-123!x' },
  });
  expect(res.ok()).toBeTruthy();
  return { email, password: 'Long-pass-123!x', ...(await res.json()) };
};

test('portfolio prints readable dark-on-white even in Dark mode and has zero overflow at 320px', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const u = await register(request, `port-${info.project.name}`);
  const put = await request.put('/api/portfolio/me', {
    headers: { Authorization: `Bearer ${u.token}` },
    data: { headline: 'Systems Engineer', bio: 'Verified portfolio print check.', showProjects: true, showCertificates: true },
  });
  expect(put.ok()).toBeTruthy();
  const { code } = await put.json();

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/portfolio/${code}`, { waitUntil: 'networkidle' });
  await expect(page.getByText('Systems Engineer')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  // Switch to Dark mode, then emulate print media: text must remain visible AND dark ink on white paper.
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.emulateMedia({ media: 'print' });
  const printState = await page.evaluate(() => {
    const root = document.getElementById('root');
    const h1 = document.querySelector('h1');
    return {
      rootDisplay: root ? getComputedStyle(root).display : '',
      bodyBg: getComputedStyle(document.body).backgroundColor,
      h1Color: h1 ? getComputedStyle(h1).color : '',
    };
  });
  expect(printState.rootDisplay).not.toBe('none');
  expect(printState.bodyBg).toBe('rgb(255, 255, 255)');
  expect(printState.h1Color).toBe('rgb(15, 23, 42)');
  expect(errors).toEqual([]);
});

test('StartPlan double-click submits once and re-enables button on failure', async ({ page, request }, info) => {
  const u = await register(request, `dbl-${info.project.name}`);
  await page.addInitScript(t => localStorage.setItem('authToken', t), u.token);

  let postCount = 0;
  await page.route('**/api/jobs', async route => {
    if (route.request().method() === 'POST') {
      postCount++;
      await new Promise(r => setTimeout(r, 300));
      await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ message: 'Rate limited' }) });
      return;
    }
    await route.continue();
  });

  await page.goto('/start?topic=SingleSubmitCheck', { waitUntil: 'networkidle' });
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: /next/i }).click();
  }
  const createBtn = page.getByRole('button', { name: /create my course/i });
  await expect(createBtn).toBeVisible();
  // Queue two submissions in one tick, before asynchronous validation finishes.
  await createBtn.evaluate(btn => {
    btn.form.requestSubmit(btn);
    btn.form.requestSubmit(btn);
  });
  // Immediately disabled while in flight, so a second click cannot double-submit.
  await expect(page.getByRole('button', { name: /creating/i })).toBeDisabled();
  // Once the 429 settles, the button recovers so the learner can retry.
  await expect(createBtn).toBeEnabled({ timeout: 5000 });
  expect(postCount).toBe(1);
});

test('Forum recovers after a transient 503 during in-app SPA navigation', async ({ page, request }, info) => {
  const u = await register(request, `forum-${info.project.name}`);
  await page.addInitScript(t => localStorage.setItem('authToken', t), u.token);

  let failOnce = true;
  await page.route('**/api/forum/posts', async route => {
    if (failOnce && route.request().method() === 'GET') {
      failOnce = false;
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Temporary outage' }) });
      return;
    }
    await route.continue();
  });

  // Stay in the same React tree (no full reload) so useForum's loadedFor ref is truly exercised.
  await page.goto('/', { waitUntil: 'networkidle' });
  const openMenuIfHidden = async (name) => {
    const link = page.getByRole('link', { name }).first();
    if (page.viewportSize().width < 768) {
      // Wait until the previous mobile sheet has finished its closing animation.
      await expect(page.locator('[data-sidebar="sidebar"][data-mobile="true"]')).toHaveCount(0);
      await page.getByRole('button', { name: /show or hide the menu/i }).click();
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    }
    return link;
  };

  // Navigate to Forum (hits 503)
  let forumLink = await openMenuIfHidden(/^Forum$/i);
  if (!(await forumLink.isVisible().catch(() => false))) {
    await page.getByRole('button', { name: /community/i }).click();
  }
  const outage = page.waitForResponse(r => r.url().endsWith('/api/forum/posts') && r.status() === 503);
  await forumLink.click();
  await expect(page).toHaveURL(/\/forum/);
  await outage;

  // Navigate back to Home in-app, then back to Forum in-app (200 OK)
  const homeLink = await openMenuIfHidden(/^Home$/i);
  await homeLink.click();
  await expect(page).toHaveURL(/\/$/);

  forumLink = await openMenuIfHidden(/^Forum$/i);
  const recovery = page.waitForResponse(r => r.url().endsWith('/api/forum/posts') && r.ok());
  await forumLink.click();
  await expect(page).toHaveURL(/\/forum/);
  await recovery;
  await expect(page.getByRole('region', { name: 'Pinned discussions' })
    .getByRole('heading', { name: 'Share Your Learning Plan!' })).toBeVisible();
});

test('Lesson page and TopBar have zero overflow or collision at 320px width', async ({ page, request }, info) => {
  const u = await register(request, `top320-${info.project.name}`);
  const imp = await request.post(`/api/users/${u.user.id}/import`, {
    headers: { Authorization: `Bearer ${u.token}` },
    data: {
      plans: [{
        topic: 'NarrowTest',
        title: 'SuperLongUnbrokenCourseTitleWithoutAnySpacesAtAllFor320pxCheck',
        autoWrite: false,
        modules: [{
          title: 'Module 1',
          description: 'Desc',
          lessons: [{
            title: 'VeryLongUnbrokenLessonNameForNarrowScreenHeaderCheck320px',
            description: 'Desc',
            concepts: ['A'],
            contentParts: [{ type: 'explanation', header: 'Intro', content: 'Hello world.' }],
          }],
        }],
      }],
    },
  });
  expect(imp.ok()).toBeTruthy();
  const plans = await (await request.get(`/api/users/${u.user.id}/plans`, { headers: { Authorization: `Bearer ${u.token}` } })).json();
  const plan = plans[0];
  const lesson = plan.modules[0].lessons[0];

  await page.addInitScript(t => localStorage.setItem('authToken', t), u.token);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/plans/${plan.id}/lessons/${lesson.id}`, { waitUntil: 'networkidle' });
  await expect(page.locator('h1')).toBeVisible();

  const metrics = await page.evaluate(() => {
    const hdr = document.querySelector('header[data-shell="bar"]');
    const right = hdr?.lastElementChild?.getBoundingClientRect();
    const h1 = document.querySelector('h1')?.getBoundingClientRect();
    return {
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rightEdge: right ? Math.round(right.right) : 999,
      h1Right: h1 ? Math.round(h1.right) : 999,
    };
  });
  expect(metrics.docOverflow).toBeLessThanOrEqual(1);
  expect(metrics.rightEdge).toBeLessThanOrEqual(320);
  expect(metrics.h1Right).toBeLessThanOrEqual(320);
});
