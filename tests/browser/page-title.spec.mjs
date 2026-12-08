import { expect, test } from '@playwright/test';

// The browser tab names the page also when it is opened straight from its address (a bookmark, a refresh), after the
// app's branding has loaded: "Notes · Learning with AI", or "Notes · <the app name an admin set>". Signs in as the
// learner tests/browser/run.sh made (sign-ups are limited); reads pages only.
test('the tab names the page on a direct load', async ({ browser, playwright, baseURL }) => {
  const env = process.env;
  expect(env.LWA_LEARNER_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const api = await playwright.request.newContext({ baseURL });
  const res = await api.post('/api/auth/login', { data: { email: env.LWA_LEARNER_EMAIL, password: env.LWA_LEARNER_PASSWORD } });
  expect(res.ok(), 'sign-in').toBeTruthy();
  const { token } = await res.json();
  await api.dispose();

  // No service worker here, so the branding answer can be swapped for a white-label name below.
  const view = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await view.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  const opened = async path => {
    await page.goto(path);
    await page.waitForLoadState('networkidle'); // the branding has loaded by now
  };

  await opened('/notes');
  await expect(page).toHaveTitle('Notes · Learning with AI');
  await opened('/scorm-courses');
  await expect(page).toHaveTitle('SCORM Courses · Learning with AI');

  await page.route('**/api/branding', async route => {
    const real = await route.fetch();
    await route.fulfill({ response: real, json: { ...(await real.json()), appName: 'Acme Academy' } });
  });
  await opened('/review');
  await expect(page).toHaveTitle('Review · Acme Academy');
  await view.close();
  expect(errors).toEqual([]);
});
