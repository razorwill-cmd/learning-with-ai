/* global document, getComputedStyle, localStorage, window */
import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('the page theme reaches public links, account forms, courses and workspaces', async ({ page, request }, info) => {
  test.setTimeout(160000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const take = name => page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  const mobile = info.project.name === 'phone';
  const check = async (path, selector) => {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const panel = page.locator(selector).first();
    await expect(panel, path).toBeVisible({ timeout: 8000 });
    const result = await panel.evaluate(async el => {
      await document.fonts.ready;
      const r = el.getBoundingClientRect();
      const canvas = el.closest('.page, .page-fixed, .page-canvas, .auth-canvas, .book');
      return {
        backdrop: !!canvas && getComputedStyle(canvas).backgroundImage !== 'none',
        fits: r.left >= -1 && r.right <= window.innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect.soft(result, path).toEqual({ backdrop: true, fits: true, overflow: 0 });
  };
  await page.addInitScript(() => {
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
  });
  await check('/', '.course-hero');
  for (const path of ['/login', '/register', '/reset/example']) {
    await check(path, '.auth-canvas .page-banner');
    if (path === '/login') await take('login');
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 450 });
      const last = page.locator('.auth-canvas button').last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      await page.setViewportSize(info.project.use.viewport);
    }
  }
  const reg = await request.post('/api/auth/register', { data: { name: 'Elena', email: 'pages-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { user, token } = await reg.json();
  const headers = { Authorization: 'Bearer ' + token };
  const post = async (path, data) => {
    const res = await request.post('/api' + path, { data, headers });
    expect(res.ok(), path + ' ' + res.status()).toBeTruthy();
    return res.json();
  };
  const quiz = [{ question: 'Which is a star?', options: ['Sun','Venus','Earth','Moon'], correctOptionIndex: 0, explanation: 'The Sun is a star.' }];
  await post('/users/' + user.id + '/import', { plans: [{
    title: 'Astronomy essentials', topic: 'The night sky', autoWrite: false, modules: [
      { title: 'Our solar system', quiz, lessons: [{ title: 'Our nearest star', completed: true,
        contentParts: [{ type: 'explanation', content: 'The Sun is at the center of our solar system.' }] }] },
      { title: 'Stargazing', lessons: [], quiz },
    ],
  }] });
  const [plan] = await (await request.get('/api/users/' + user.id + '/plans', { headers })).json();
  const course = '/plans/' + plan.id;
  const first = plan.modules[0];
  const share = await post(course + '/share');
  const portfolio = await request.put('/api/portfolio/me', { headers, data: { headline: 'Stargazer', bio: 'Learning astronomy.', showProjects: true, showCertificates: true } });
  expect(portfolio.ok()).toBeTruthy();
  await check('/portfolio/' + (await portfolio.json()).code, '.page-banner');
  await check('/shared/' + share.token, '.page-banner');
  await check('/certificates/missing', '.page-canvas .card');
  await check('/transcripts/missing', '.book .book-toolbar.sticky');
  const report = await post('/help', { kind: 'idea', text: 'Add an observation calendar.', page: '/', agent: 'test' });
  const thread = await post('/forum/posts', { title: 'Finding planets at night', content: 'Where do I begin?' });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  const paths = ['/', '/start', '/analytics', '/planner', '/profile', '/settings', '/settings/transcript', '/knowledge-map',
    '/notes', '/projects', '/podcasts', '/review', '/weak-spots', '/inbox', '/invitations', '/tutor', '/live-chat',
    '/forum', '/forum/' + thread.id, '/forum/static-faq-post', '/forum/static-share-plan-post', '/forum/static-request-post',
    '/scorm-courses', '/sample', '/help-desk', '/help-desk/' + report.id,
    course, course + '/modules/' + first.id + '/quiz', course + '/modules/' + first.id + '/project'];
  for (const path of paths) {
    await check(path, 'main .page-banner');
    if (path === '/settings') {
      const details = await page.locator('main .page-banner').evaluate(el => {
        const root = document.documentElement;
        const colors = [];
        for (const theme of ['light', 'mixed', 'dark']) {
          root.dataset.theme = theme;
          for (const accent of ['blue','indigo','purple','pink','red','orange','yellow','green','graphite','teal']) {
            root.dataset.accent = accent;
            const css = getComputedStyle(el);
            const tint = 'rgb(' + css.getPropertyValue('--accent').trim().split(/\s+/).join(', ') + ')';
            colors.push(css.backgroundImage.includes(tint.replace('rgb(', 'rgba(').slice(0,-1) + ','));
          }
        }
        const pattern = getComputedStyle(el, '::before').maskImage !== 'none';
        root.classList.add('lwa-high-contrast');
        const plain = getComputedStyle(el, '::before').display === 'none' && getComputedStyle(el).backgroundImage === 'none';
        root.classList.remove('lwa-high-contrast');
        return { colors: colors.filter(Boolean).length, pattern, plain };
      });
      expect.soft(details).toEqual({ colors: 30, pattern: true, plain: true });
    }
    if (path === '/analytics' || path === '/profile' || path === '/settings' || path === course) {
      await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.accent = theme === 'light' ? 'indigo' : 'teal';
      }, path === '/profile' ? 'light' : path === '/settings' ? 'mixed' : 'dark');
      await take(path === course ? 'course' : path.slice(1));
    }
  }
  await check(course + '/lessons/' + first.lessons[0].id, '.lesson-sheet');
  await page.goto(course + '/book');
  await expect(page.locator('.book.paper .book-toolbar.sticky')).toBeVisible();
  await check('/unlisted-page', '.page .card');
  expect(errors).toEqual([]);
});
