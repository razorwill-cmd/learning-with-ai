import { expect, test } from '@playwright/test';

// Verifies Learning Analytics (empty vs. active retention), CSP-hardened Interactive Labs,
// and Adaptive AI Teacher remediation in a real browser with zero page errors.
test('analytics, interactive lab sandbox, and adaptive remediation work cleanly', async ({ page, request }) => {
  test.setTimeout(90_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  // Reuse one account across viewport projects so the test suite stays under the
  // production /api/auth/register rate limit without weakening rate limiting.
  const email = 'smoketest-pw-li@example.invalid';
  const password = 'Long-pass-123!x';
  let authRes = await request.post('/api/auth/login', { data: { email, password } });
  if (!authRes.ok()) {
    authRes = await request.post('/api/auth/register', { data: { name: 'Taylor', email, password } });
  }
  expect(authRes.ok()).toBeTruthy();
  const { token, user } = await authRes.json();
  const headers = { Authorization: `Bearer ${token}` };

  // Reset this test user's plans so empty-account analytics is always tested deterministically.
  await request.delete(`/api/users/${user.id}/plans`, { headers });

  // 1. Empty-account analytics must return null retention (never a misleading 100%).
  const emptyRes = await request.get('/api/learning/analytics', { headers });
  expect(emptyRes.ok()).toBeTruthy();
  const emptyAnalytics = await emptyRes.json();
  expect(emptyAnalytics.overview.retentionRate).toBeNull();

  await page.addInitScript(t => { try { localStorage.setItem('authToken', t); } catch {} }, token);
  await page.goto('/analytics');
  await expect(page.getByText('Estimated retention')).toBeVisible();
  await expect(page.getByText('Not enough data')).toBeVisible();

  // 2. Import a course with a lesson + quiz, finish the lesson, and verify analytics updates.
  const quiz = [
    {
      question: 'Which rule governs Rust ownership?',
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
        title: 'Rust Ownership Lab',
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
  const plan = (await (await request.get(`/api/users/${user.id}/plans`, { headers })).json())[0];
  const mod = plan.modules[0];
  const lesson = mod.lessons[0];

  // Mark lesson complete and verify analytics now computes an estimated retention percentage.
  await request.post(`/api/plans/${plan.id}/lessons/${lesson.id}/complete`, { headers });
  const activeRes = await request.get('/api/learning/analytics', { headers });
  const activeAnalytics = await activeRes.json();
  expect(typeof activeAnalytics.overview.retentionRate).toBe('number');
  expect(activeAnalytics.overview.lessonsCompleted).toBe(1);

  await page.goto('/analytics');
  await expect(page.getByRole('link', { name: 'Rust Ownership Lab', exact: true })).toBeVisible();
  await expect(page.getByText(`${activeAnalytics.overview.retentionRate}%`).first()).toBeVisible();

  // 3. Interactive Lab: verify strict sandbox + CSP + stripped <base> + working JS inside iframe.
  await page.goto(`/plans/${plan.id}/lessons/${lesson.id}`);
  await page.getByRole('button', { name: /Interactive Lab/i }).click();
  const iframe = page.locator('iframe[sandbox="allow-scripts"]');
  await expect(iframe).toBeVisible({ timeout: 20_000 });
  await expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer');
  const srcdoc = await iframe.getAttribute('srcdoc');
  expect(srcdoc).toContain("default-src 'none'");
  expect(srcdoc).not.toContain('<base');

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
  await expect(page.getByText('Which rule governs Rust ownership?')).toBeVisible();
  await page.getByRole('button', { name: /Teach me differently/i }).click();
  await expect(page.getByText('Confusing ownership with borrowing.')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Which statement about ownership is true?')).toBeVisible();
  await page.getByRole('button', { name: /One owner at a time/i }).click();
  await expect(page.getByText(/Spot on!/i)).toBeVisible();

  expect(errors).toEqual([]);
});
