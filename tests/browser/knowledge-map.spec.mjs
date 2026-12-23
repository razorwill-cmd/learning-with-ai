/* global document, innerWidth, localStorage, getComputedStyle */
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// The knowledge map: every concept is on it, nothing covers a course's name, the next step is marked, and it works
// with a keyboard and on a phone.
const lesson = (title, ...concepts) => ({ title, concepts, contentParts: [{ type: 'explanation', header: 'Step', content: 'Text.' }] });
const quiz = [{ question: 'Q?', options: ['a', 'b', 'c', 'd'], correctOptionIndex: 0, explanation: 'Because.' }];
const COURSES = [
  { title: 'Building and Training AI Models From Scratch: A Complete Hands-On Guide', modules: [
    { title: 'What Is an AI Model? The Big Picture', quiz, lessons: [lesson('Models everywhere', 'Data types', 'Neural networks', 'Training loop', 'Inference', 'Parameters'), lesson('How machines learn', 'Gradient descent', 'Loss function', 'Overfitting and why a model that memorises its training data does badly')] },
    { title: 'Just Enough Python and Math', lessons: [lesson('Arrays', 'NumPy arrays', 'Broadcasting', 'Vector shapes', 'Dot product', 'Matrix multiplication'), lesson('Functions', 'Recursion', 'Closures', 'Generators', 'Decorators')] },
    { title: 'Evaluating Models: Overfitting, Underfitting and Metrics', lessons: [lesson('Metrics', 'Precision', 'Recall', 'Confusion matrix', 'ROC curve', 'Last concept of all')] },
    ...Array.from({ length: 9 }, (_, i) => ({ title: `Later module ${i + 4}`, lessons: [] })),
  ] },
  { title: 'Python Engineering Mastery', modules: [{ title: 'Functions in depth', lessons: [lesson('Calling yourself', 'Recursion', 'Data privacy', 'Neural network layers')] }] },
  { title: '한국어 문법', modules: [{ title: '기초', lessons: [lesson('조사', '주격 조사', '목적격 조사')] }] },
  { title: 'Docker Fundamentals to Production', modules: [{ title: 'Images', lessons: [lesson('Layers', 'Image layers', 'Build cache')] }, { title: 'Networks', lessons: [] }] },
];

test('the map shows everything learned, in order, and what is next', async ({ page, request }, info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // One account for every size: sign-ups are limited.
  const who = { email: 'smoketest-pw-kmap@example.invalid', password: 'Long-pass-123!x' };
  let res = await request.post('/api/auth/login', { data: who });
  if (!res.ok()) res = await request.post('/api/auth/register', { data: { name: 'Robin', ...who } });
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  const headers = { Authorization: `Bearer ${token}` };
  const plansNow = async () => (await request.get(`/api/users/${user.id}/plans`, { headers })).json();
  if (!(await plansNow()).length) {
    await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: COURSES.map(c => ({ topic: c.title, autoWrite: false, ...c })) } });
    const ai = (await plansNow()).find(p => p.title === COURSES[0].title);
    expect((await request.post(`/api/plans/${ai.id}/lessons/${ai.modules[0].lessons[0].id}/complete`, { headers })).ok()).toBeTruthy();
  }
  const graph = await (await request.get('/api/knowledge-graph', { headers })).json();
  const ai = graph.courses.find(c => c.title === COURSES[0].title);
  expect(ai.concepts.map(c => c.label)).toContain('Last concept of all'); // the 22nd: the map used to stop at 16
  expect(ai.next).toMatchObject({ kind: 'lesson', title: 'How machines learn' });
  // Not "data". Courses come in no fixed order, so the words are either concept's own.
  expect(graph.connections.map(c => c.sharedTerm.replace(/s$/, '')).sort()).toEqual(['Neural network', 'Recursion']);

  await page.addInitScript(t => {
    localStorage.setItem('authToken', t);
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
  }, token);
  await page.goto('/knowledge-map');
  const cards = page.locator('svg [data-item]');
  await expect(cards).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  const covered = () => page.evaluate(() => {
    const box = e => e.getBoundingClientRect();
    const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const svg = document.querySelector('svg[role="group"]');
    const texts = [...svg.querySelectorAll('text')].filter(t => t.textContent);
    const dots = [...svg.querySelectorAll('[data-module-dot]')];
    const bad = [];
    texts.forEach((t, i) => {
      if (box(t).right > box(svg).right + 1) bad.push(`cut off: ${t.textContent}`);
      for (const u of texts.slice(i + 1)) if (hit(box(t), box(u))) bad.push(`${t.textContent} / ${u.textContent}`);
      if (!t.closest('[data-module-dot]')) for (const d of dots) if (hit(box(t), box(d))) bad.push(`dot on ${t.textContent}`);
    });
    if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
    return bad;
  });
  expect(await covered()).toEqual([]);
  const area = page.locator('.knowledge-page');
  const inspector = page.getByLabel('Details');
  await expect(inspector.getByRole('link', { name: 'Open lesson' })).toHaveAttribute('href', '/plans/' + ai.id + '/lessons/' + ai.next.id);
  for (const theme of ['light', 'mixed', 'dark']) {
    for (const accent of ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'graphite', 'teal']) {
      const sizes = await area.evaluate((el, [theme, accent]) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.accent = accent;
        const style = getComputedStyle(el.querySelector('.km-art'));
        const tint = 'rgb(' + style.getPropertyValue('--accent').trim().split(/\s+/).join(', ') + ')';
        return [el.scrollWidth <= el.clientWidth + 1, style.color === tint];
      }, [theme, accent]);
      expect(sizes, theme + ' ' + accent).toEqual([true, true]);
    }
    if (theme === 'light') await page.screenshot({ path: info.outputPath('light.png') });
  }
  await page.screenshot({ path: info.outputPath('all.png') });

  await page.getByRole('button', { name: /Show links/ }).click();
  await expect(page.locator('[data-links] path')).toHaveCount(2);
  expect(await page.locator('svg[role=group]').evaluate(svg => {
    const bounds = svg.getBoundingClientRect();
    const labels = [...svg.querySelectorAll('text')].filter(el => !el.closest('[data-module-dot]'))
      .map(el => el.getBoundingClientRect());
    for (const line of svg.querySelectorAll('[data-links] path')) {
      const length = line.getTotalLength();
      for (let n = 0; n < length; n += 2) {
        const point = line.getPointAtLength(n);
        const x = bounds.left + point.x, y = bounds.top + point.y;
        if (labels.some(r => r.left < x && r.right > x && r.top < y && r.bottom > y)) return false;
      }
    }
    return true;
  }), 'connections avoid titles and next steps').toBe(true);
  await page.screenshot({ path: info.outputPath('links.png') });
  await page.getByRole('button', { name: /Hide links/ }).click();

  // Keyboard: one Tab stop, arrows move, Enter goes in, Escape comes back to the same course.
  await expect(page.locator('svg [data-item][tabindex="0"]')).toHaveCount(1);
  const aiCard = page.getByRole('button', { name: /^Building and Training AI/ }).and(cards);
  const aiAt = graph.courses.findIndex(c => c.id === ai.id);
  await cards.first().focus();
  await page.keyboard.press('End');
  await expect(cards.last()).toBeFocused();
  await page.keyboard.press('Home');
  for (let i = 0; i < aiAt; i++) await page.keyboard.press('ArrowRight');
  await expect(aiCard).toBeFocused();
  await page.screenshot({ path: info.outputPath('focus.png') });
  await page.keyboard.press('Enter');
  const next = page.locator('svg [data-item="next"]');
  await expect(next).toBeFocused();
  await expect(next).toHaveText(/Next: How machines learn/);
  await expect(page.locator('[data-module-box]')).toHaveCount(12);
  expect(await covered()).toEqual([]);
  await page.screenshot({ path: info.outputPath('course.png') });
  await page.keyboard.press('Escape');
  await expect(aiCard).toBeFocused();

  // Search, then a concept: its details are on screen with it, and say why it is linked.
  await page.getByPlaceholder(/Search concepts/).fill('recursion');
  await expect(page.getByRole('heading', { name: '2 concepts found' })).toBeVisible();
  await page.getByLabel('Details').getByRole('button', { name: /Building and Training/ }).click();
  const row = page.locator('svg [data-item][aria-pressed="true"]');
  await expect(row).toBeInViewport();
  expect(await row.evaluate(e => { const b = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); }), 'nothing covers the chosen concept').toBe(true);
  await expect(page.getByLabel('Details').getByRole('heading', { name: 'Recursion' })).toBeInViewport();
  await expect(page.getByLabel('Details').getByText(/both about “Recursion”/)).toBeVisible();
  await expect(inspector.getByRole('link', { name: 'View requirements' })).toBeVisible();
  await expect(inspector.getByRole('link', { name: 'Open lesson' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('concept.png') });
  await page.getByPlaceholder(/Search concepts/).fill('');

  // The exported picture carries its own colours.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export SVG' }).click()]);
  const svg = await readFile(await download.path(), 'utf8');
  expect(svg).toContain('Last concept of all');
  expect(svg).toMatch(/--accent:\s*\d+ \d+ \d+/);
  await download.saveAs(info.outputPath('export.svg'));

  const canFocusExport = () => page.locator('.km-actions button').evaluate(el => {
    el.focus({ preventScroll: true });
    return document.activeElement === el;
  });
  await page.getByRole('button', { name: 'Fullscreen map' }).click();
  await expect.poll(canFocusExport).toBe(false);
  await page.screenshot({ path: info.outputPath('fullscreen.png') });
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect.poll(canFocusExport).toBe(true);

  // The next step opens its lesson.
  await next.click();
  await expect(page).toHaveURL(new RegExp(`/plans/${ai.id}/lessons/${ai.next.id}`));
  await page.goBack();
  await expect(inspector.getByRole('heading', { name: 'Recursion' })).toBeVisible();
  await inspector.getByRole('link', { name: 'Show module on course map' }).click();
  await expect(page.getByRole('button', { name: /^Module 2: Just Enough/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('tab', { name: 'Outline' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.course-module-heading').nth(1)).toBeFocused();
  await expect(page.locator('.course-module-heading').nth(1)).toBeDisabled();
  await page.goBack();
  await expect(inspector.getByRole('heading', { name: 'Recursion' })).toBeVisible();
  await inspector.getByRole('link', { name: 'View requirements' }).click();
  await expect(page.locator('.course-module-heading').nth(1)).toBeFocused();
  await page.goto('/knowledge-map');
  await page.getByText('By course', { exact: true }).click();
  const search = page.getByPlaceholder(/Search concepts/);
  await search.fill('How machines learn');
  await expect(page.getByRole('button', { name: 'Gradient descent' })).toBeVisible();
  await search.fill('no matches anywhere');
  await expect(page.getByText('No matching concepts')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByText('Bridges (2)', { exact: true }).click();
  await page.getByRole('group', { name: 'Filter by memory strength' }).getByRole('button', { name: /Weak concepts/ }).click();
  await expect(page.getByText('No cross-course bridges found')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByText('Bridges (2)', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a passed module with unread lessons leads to the standalone assessment', async ({ page, request }, info) => {
  const reg = await request.post('/api/auth/register', { data: {
    name: 'Morgan', email: `map-next-${info.project.name}-${Date.now()}@example.invalid`, password: 'Long-pass-123!x',
  } });
  expect(reg.ok()).toBeTruthy();
  const { token, user } = await reg.json();
  const headers = { Authorization: 'Bearer ' + token };
  const imported = await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [
    { title: 'Placement course', topic: 'Placement', autoWrite: false, modules: [
      { title: 'Already known', quizPassed: true, quizScore: 90, quiz, lessons: [lesson('Prior knowledge', 'A concept')] },
      { title: 'Final assessment', quiz, lessons: [] },
    ] },
  ] } });
  expect(imported.ok()).toBeTruthy();
  const graph = await (await request.get('/api/knowledge-graph', { headers })).json();
  const c = graph.courses[0];
  expect(c.next).toMatchObject({ kind: 'quiz', moduleId: c.modules[1].id });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/knowledge-map?course=' + c.id);
  const next = page.locator('svg [data-item="next"]');
  await expect(next).toHaveText('Next: take the quiz');
  const area = page.locator('.knowledge-page');
  expect(await area.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await next.click();
  await expect(page.getByRole('heading', { name: 'Q?' })).toBeVisible();
  await page.goto('/plans/' + c.id + '?view=map');
  const map = page.getByRole('region', { name: 'Course map' });
  await expect(map.locator('[aria-current=step]')).toContainText('Quiz ready');
  await map.locator('[aria-current=step]').click();
  await expect(page.locator('[data-current=true]').getByRole('button', { name: 'Take the quiz' })).toBeEnabled();
});
