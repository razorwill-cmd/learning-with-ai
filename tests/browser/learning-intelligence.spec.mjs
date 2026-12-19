import { expect, test } from '@playwright/test';

// Verifies Learning Analytics (nothing measured yet vs. a finished lesson), CSP-hardened Interactive Labs,
// and Adaptive AI Teacher remediation in a real browser with zero page errors.
test('analytics, interactive lab sandbox, and adaptive remediation work cleanly', async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // Reuse one account across viewport projects so the full suite stays within
  // the production /api/auth/register rate limit without weakening rate limiting.
  const email = 'smoketest-pw-li@example.invalid';
  const password = 'Long-pass-123!x';
  let authRes = await request.post('/api/auth/login', { data: { email, password } });
  if (!authRes.ok()) {
    authRes = await request.post('/api/auth/register', { data: { name: 'Taylor', email, password } });
  }
  expect(authRes.ok()).toBeTruthy();
  const { token, user } = await authRes.json();
  const headers = { Authorization: `Bearer ${token}` };

  await page.addInitScript(t => { try { localStorage.setItem('authToken', t); } catch {} }, token);

  // 1. With nothing answered yet, analytics says so instead of showing a number.
  const initialAnalytics = await (await request.get('/api/learning/analytics', { headers })).json();
  if (initialAnalytics.overview.lessonsCompleted === 0) {
    expect(initialAnalytics.overview.reviewsRight).toBeNull();
    await page.goto('/analytics');
    await expect(page.getByText('Reviews answered right')).toBeVisible();
    await expect(page.getByText('No reviews yet')).toBeVisible();
  }

  // 2. Import an isolated course for this viewport project so parallel workers never collide.
  const planTitle = `Rust Ownership Lab ${testInfo.project.name}`;
  const quiz = [
    {
      question: `Which rule governs Rust ownership (${testInfo.project.name})?`,
      options: ['Single owner at a time', 'Garbage collector only', 'No stack variables', 'Global pointers'],
      correctOptionIndex: 0,
      explanation: 'Every value has a single owner.',
    },
  ];
  await request.post(`/api/users/${user.id}/import`, {
    headers,
    data: {
      plans: [{
        topic: 'Rust',
        title: planTitle,
        autoWrite: false,
        modules: [{
          title: 'Ownership Basics',
          quiz,
          lessons: [{
            title: 'Intro to Ownership',
            description: 'How ownership prevents memory bugs.',
            concepts: ['Ownership'],
            contentParts: [{ type: 'explanation', content: 'Rust tracks **ownership** at compile time.' }],
          }],
        }],
      }],
    },
  });
  const allPlans = await (await request.get(`/api/users/${user.id}/plans`, { headers })).json();
  const plan = allPlans.find(p => p.title === planTitle);
  expect(plan).toBeTruthy();
  const mod = plan.modules[0];
  const lesson = mod.lessons[0];

  // Mark the lesson complete: analytics counts it, and the course's progress.
  await request.post(`/api/plans/${plan.id}/lessons/${lesson.id}/complete`, { headers });
  const activeAnalytics = await (await request.get('/api/learning/analytics', { headers })).json();
  expect(activeAnalytics.overview.lessonsCompleted).toBeGreaterThanOrEqual(1);
  expect(activeAnalytics.courses.find(c => c.id === plan.id).percent).toBe(90); // the quiz is still to pass

  await page.goto('/analytics');
  await expect(page.getByRole('link', { name: planTitle, exact: true })).toBeVisible();
  await expect(page.locator(`[data-course="${plan.id}"]`).getByText('90%', { exact: true })).toBeVisible();

  // 3. Interactive Lab: verify strict sandbox + isolated CSP + stripped <base> + working JS inside iframe.
  await page.goto(`/plans/${plan.id}/lessons/${lesson.id}`);
  await page.getByRole('button', { name: 'Practice lab' }).click();
  const iframe = page.locator('iframe[sandbox="allow-scripts"]');
  await expect(iframe).toBeVisible({ timeout: 20_000 });
  await expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer');
  const frameUrl = await iframe.getAttribute('src');
  expect(frameUrl).toContain('/lab/frame');
  const frameRes = await request.get(frameUrl, { headers });
  expect(frameRes.ok()).toBeTruthy();
  expect(frameRes.headers()['content-security-policy']).toContain("default-src 'none'");
  const frameHtml = await frameRes.text();
  expect(frameHtml).toContain("default-src 'none'");
  expect(frameHtml).not.toContain('<base');

  const frame = page.frameLocator('iframe[sandbox="allow-scripts"]');
  await expect(frame.locator('#val')).toHaveText('0');
  await frame.locator('#inc').click();
  await expect(frame.locator('#val')).toHaveText('1');
  await page.getByRole('button', { name: 'Close' }).click();

  // 4. Adaptive AI Teacher remediation: submit a wrong quiz answer so it appears in Weak Spots,
  //    then trigger "Teach me differently" and answer the fresh check question.
  await request.post(`/api/plans/${plan.id}/modules/${mod.id}/quiz/result`, {
    headers,
    data: { answers: [1] },
  });
  await page.goto('/weak-spots');
  const card = page.locator('[data-weak]', { hasText: `Which rule governs Rust ownership (${testInfo.project.name})?` });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Explain it' }).click();
  await card.getByRole('button', { name: 'Explain it another way' }).click();
  await expect(card.getByText('Confusing ownership with borrowing.')).toBeVisible({ timeout: 20_000 });
  await expect(card.getByText('Which statement about ownership is true?')).toBeVisible();
  await card.getByRole('button', { name: /One owner at a time/i }).click();
  await expect(card.getByText(/Spot on!/i)).toBeVisible();

  expect(errors).toEqual([]);
});
