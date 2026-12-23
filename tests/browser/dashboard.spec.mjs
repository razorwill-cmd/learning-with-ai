/* global document, getComputedStyle, localStorage */
import { test, expect } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('dashboard personalizes the next step and keeps goal, layout and AI controls independent', async ({ page, request }, info) => {
  test.setTimeout(80000);
  const errors = [], calls = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.url().endsWith('/api/ai/chat')) calls.push(r.postDataJSON()); });
  const register = await request.post('/api/auth/register', { data: { name: 'Elena', email: 'home-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x' } });
  expect(register.ok()).toBeTruthy();
  const { user, token } = await register.json();
  const headers = { Authorization: 'Bearer ' + token };
  const post = async (path, data) => {
    const response = await request.post(path, { headers, data });
    expect(response.ok(), path).toBeTruthy();
    return response.json();
  };
  const quiz = [{ question: 'Which is a star?', options: ['Sun', 'Earth', 'Mercury', 'Venus'], correctOptionIndex: 0, explanation: 'The Sun is a star.' }];
  const lesson = (title, completed = false) => ({ title, completed, concepts: ['Stars'], contentParts: [{ type: 'explanation', content: 'Stars produce light.' }] });
  const plans = [
    { title: 'Astronomy essentials', topic: 'The sky', autoWrite: false, modules: [
      { title: 'Our solar system', lessons: [lesson('Meet the planets', true)], quiz, quizPassed: true, quizScore: 100 },
      { title: 'The night sky', lessons: [lesson('Reading a star chart', true), lesson('Finding the North Star')], quiz },
      { title: 'Beyond our galaxy', lessons: [lesson('Galaxies')], quiz },
    ] },
    { title: 'Introduction to photography', topic: 'Cameras', autoWrite: false, modules: [{ title: 'Light', lessons: [lesson('Aperture and depth')] }] },
    { title: 'Python for data science', topic: 'Python', autoWrite: false, modules: [{ title: 'Data', lessons: [lesson('Your first notebook')] }] },
  ];
  const imported = await request.post('/api/users/' + user.id + '/import', { headers, data: { plans } });
  expect(imported.ok()).toBeTruthy();
  const saved = await (await request.get('/api/users/' + user.id + '/plans', { headers })).json();
  const sky = saved.find(p => p.title === plans[0].title);
  const topic = 'Which telescope should a beginner use? ' + info.project.name + ' ' + user.id;
  const thread = await post('/api/forum/posts', { title: topic, content: 'I would like to see the Moon.' });
  await post('/api/forum/posts/' + thread.id + '/comments', { content: 'Start with binoculars.' });
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  const button = name => page.getByRole('button', { name, exact: true });
  const region = name => page.getByRole('region', { name, exact: true });
  const goal = page.getByRole('combobox', { name: 'Daily activity goal' });
  await page.goto('/');
  await expect(region('Current plan')).toContainText('Finding the North Star');
  await expect(region('Discover').getByRole('link', { name: topic })).toHaveAttribute('href', '/forum/' + thread.id);
  await expect(region('Achievements')).toContainText('45 XP');
  // Keep the header at the top even if the card has a minimum height.
  const achievements = region('Achievements');
  const topGap = await achievements.evaluate(card => {
    card.style.minHeight = '700px';
    const start = card.getBoundingClientRect().top + card.clientTop + parseFloat(getComputedStyle(card).paddingTop);
    return card.firstElementChild.getBoundingClientRect().top - start;
  });
  expect(Math.abs(topGap)).toBeLessThan(1);
  await achievements.evaluate(card => card.style.removeProperty('min-height'));
  await expect(page.getByRole('group', { name: 'Daily activities' }).getByRole('button')).toHaveCount(7);
  await expect(region('Study activity')).toBeVisible();
  expect(calls).toHaveLength(0);
  await goal.click();
  await page.getByRole('option', { name: '5/day', exact: true }).click();
  await expect(goal).toContainText('5/day');
  await expect(region('Study activity')).toContainText('of 5');
  const fits = () => page.locator('.page').evaluate(e => {
    const right = e.getBoundingClientRect().right;
    return [...e.querySelectorAll('section, li, button, p, [data-widget]')].filter(x =>
      !x.closest('.overflow-x-auto') && x.getBoundingClientRect().right > right + 1).map(x => x.textContent.slice(0, 36));
  });
  const accents = ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'graphite', 'teal'];
  for (const theme of ['mixed', 'light', 'dark']) for (const accent of accents) {
    await page.evaluate(([theme, accent]) => {
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.accent = accent;
    }, [theme, accent]);
    expect(await fits(), theme + ' ' + accent).toEqual([]);
    expect(await page.locator('.dash-glass').evaluate(el => getComputedStyle(el).color ===
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().replace(/ +/g, ', ').replace(/^(.*)$/, 'rgb($1)'))).toBe(true);
  }
  await page.locator('.page').evaluate(el => el.scrollTop = 0);
  await page.screenshot({ path: info.outputPath('dashboard.png'), animations: 'disabled' });
  await button('Module 3 · Beyond our galaxy · Locked').click();
  await expect(region('Module mastery')).toContainText('Pass the previous module');
  await region('Module mastery').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: info.outputPath('mastery.png'), animations: 'disabled' });
  await button('Ask AI coach').click();
  await expect(button('Get another suggestion')).toBeVisible({ timeout: 15000 });
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ planId: sky.id, mode: 'tutor' });
  await page.route('**/api/ai/chat', r => r.fulfill({ status: 503, json: { message: 'Offline' } }));
  await button('Get another suggestion').click();
  await expect(region('Study coach').getByRole('alert')).toContainText('couldn’t finish');
  await button('Customize').click();
  const editor = page.getByRole('dialog', { name: 'Customize dashboard' });
  const model = editor.locator('.layout-model [data-widget]');
  const narrow = info.project.name === 'phone';
  const preview = async () => { if (narrow) await button('Preview').click(); };
  const edit = async () => { if (narrow) await button('Edit sections').click(); };
  const checkLayout = async () => {
    // Wait for the responsive grid to settle after resizing the viewport.
    await expect.poll(() => editor.evaluate(el => [el, ...el.querySelectorAll('li, button, .layout-body, .layout-list, .layout-model, .layout-name, .layout-preview, .layout-choice, [data-widget]')]
      .filter(item => item.scrollWidth > item.clientWidth + 1)
      .map(item => [item.className, item.clientWidth, item.scrollWidth]))).toEqual([]);
  };
  await expect(editor).toContainText('8 of 8 visible');
  await expect(editor).toContainText('Activity goal and 7-day chart');
  await checkLayout();
  if (info.project.name === 'laptop') {
    const list = editor.locator('.layout-list');
    expect(await list.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  }
  await page.screenshot({ path: info.outputPath('customize.png'), animations: 'disabled' });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; document.documentElement.dataset.accent = 'indigo'; });
  await checkLayout();
  await page.screenshot({ path: info.outputPath('customize-light.png'), animations: 'disabled' });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.dataset.accent = 'teal'; });
  if (narrow) {
    for (const [width, height] of [[1024, 768], [768, 1024], [641, 390], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await checkLayout();
    }
  }
  await preview();
  await checkLayout();
  await expect(model).toHaveCount(8);
  const rowTops = () => model.evaluateAll(tiles => tiles.map(t => t.offsetTop));
  if (narrow) {
    await expect(button('Phone')).toHaveAttribute('aria-pressed', 'true');
    await button('Desktop').click();
  }
  const rows = await rowTops();
  expect(rows[0]).toBe(rows[1]);
  expect(rows[2]).toBeGreaterThan(rows[1]);
  await button('Phone').click();
  expect(new Set(await rowTops()).size).toBe(8);
  await button('Desktop').click();
  await edit();
  if (narrow) await page.setViewportSize({ width: 390, height: 800 });
  const hide = editor.getByRole('button', { name: /^Hide / });
  for (let i = 0; i < 8; i++) await hide.first().click();
  await expect(button('Save layout')).toBeDisabled();
  await expect(editor.getByRole('alert')).toContainText('Keep at least one');
  await button('Show Trending discussions').click();
  await expect(button('Save layout')).toBeEnabled();
  await button('Cancel').click();
  await button('Customize').click();
  await expect(editor).toContainText('8 of 8 visible');
  await button('Hide Trending discussions').click();
  await expect(button('Show Trending discussions')).toHaveText('Hidden');
  await expect(button('Auto width for Trending discussions')).toBeDisabled();
  await button('Move Daily goal and week up').click();
  const full = button('Full width for Daily goal and week');
  await full.click();
  await full.click();
  await expect(full).toHaveAttribute('aria-pressed', 'true');
  await button('Auto width for Daily goal and week').click();
  await expect(full).toHaveAttribute('aria-pressed', 'false');
  await full.click();
  await preview();
  await expect(model).toHaveCount(7);
  await expect(model.first()).toHaveAttribute('data-widget', 'week');
  await expect(model.first()).toHaveAttribute('data-wide', 'true');
  const updatedRows = await rowTops();
  expect(updatedRows[1]).toBeGreaterThan(updatedRows[0]);
  await button('Save layout').click();
  await page.reload();
  await expect(goal).toContainText('5/day');
  await expect(page.locator('[data-widget]').first()).toHaveAttribute('data-widget', 'week');
  await expect(page.locator('[data-widget]').first()).toHaveAttribute('data-wide', 'true');
  await expect(region('Discover')).toHaveCount(0);
  expect(await page.evaluate(id => JSON.parse(localStorage.getItem('lwa:dashboard:' + id))[0].id, user.id)).toBe('week');
  await button('Customize').click();
  await button('Reset layout').click();
  await button('Save layout').click();
  await expect(region('Discover')).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search plans' });
  await search.fill('no results expected');
  await expect(button('Clear search and filters')).toBeVisible();
  await search.fill('photography');
  await expect(region('Your plans').getByRole('button', { name: /Resume / })).toHaveCount(1);
  await button('Resume Introduction to photography').click();
  await expect(page.getByRole('heading', { name: 'Aperture and depth', exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('a saved three-column layout matches the preview with a separate quiz chart', async ({ page, request }, info) => {
  const register = await request.post('/api/auth/register', { data: {
    name: 'Elena', email: 'layout-' + info.project.name + '-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x',
  } });
  expect(register.ok()).toBeTruthy();
  const { user, token } = await register.json();
  const headers = { Authorization: 'Bearer ' + token };
  const modules = Array.from({ length: 12 }, (_, i) => ({
    title: 'Exploring the solar system ' + (i + 1), lessons: [{ title: 'Planets', completed: i < 3 }],
    quiz: [{ question: 'Which is a star?', options: ['Sun', 'Moon'], correctOptionIndex: 0, explanation: 'The Sun is a star.' }],
    ...(i < 3 ? { quizPassed: true, quizScore: [80, 75, 90][i] } : {}),
  }));
  const imported = await request.post('/api/users/' + user.id + '/import', {
    headers, data: { plans: [{ title: 'Astronomy essentials', topic: 'The sky', autoWrite: false, modules }] },
  });
  expect(imported.ok()).toBeTruthy();
  const original = ['today', 'week', 'coach', 'courses', 'mastery', 'achievements', 'community', 'activity']
    .map(id => ({ id, hidden: false, wide: id === 'courses' }));
  const key = 'lwa:dashboard:' + user.id;
  await page.addInitScript(({ token, original, key }) => {
    localStorage.setItem('authToken', token);
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(original));
  }, { token, original, key });
  await page.route('**/api/forum/trending*', route => route.fulfill({ json: [] }));
  await page.goto('/');
  const button = name => page.getByRole('button', { name, exact: true });
  const scoreCard = page.getByRole('region', { name: 'Best quiz scores' });
  await expect(scoreCard).toBeVisible();
  const widgets = page.locator('.page .dashboard-flow > [data-widget]');
  const model = page.locator('.layout-model [data-widget]');
  const dimensions = tiles => tiles.evaluateAll(nodes => nodes.map(el => {
    const rect = el.getBoundingClientRect();
    return { id: el.dataset.widget, y: Math.round(rect.y), width: Math.round(rect.width) };
  }));
  const rows = async tiles => {
    const sizes = await dimensions(tiles);
    return sizes.map(({ id, y }, index) => [id, index > 0 && sizes[index - 1].y === y]);
  };
  const narrow = info.project.name === 'phone';
  const desktop = info.project.name === 'desktop';
  const openModel = async () => { if (narrow) await button('Preview').click(); };
  const edit = async () => { if (narrow) await button('Edit sections').click(); };
  await expect(widgets).toHaveCount(9);
  const savedRows = await rows(widgets);
  if (desktop) {
    expect(savedRows.slice(4, 7)).toEqual([['mastery', false], ['achievements', true], ['community', true]]);
    const heights = await widgets.evaluateAll(tiles => tiles.map(tile => tile.clientHeight));
    expect(heights[6]).toBeLessThan(heights[4]);
  }
  await button('Customize').click();
  await expect(button('Hide Best quiz scores')).toBeVisible();
  if (info.project.name === 'laptop') {
    const list = page.locator('.layout-list');
    expect(await list.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  }
  await openModel();
  await expect.poll(() => rows(model)).toEqual(savedRows);
  await page.screenshot({ path: info.outputPath('matching-editor.png'), animations: 'disabled' });
  await edit();
  await button('Move Best quiz scores up').click();
  await button('Full width for Best quiz scores').click();
  await openModel();
  const draftRows = await rows(model);
  await button('Full-size preview').click();
  await expect(page.getByRole('region', { name: 'Dashboard preview' })).toBeVisible();
  await expect.poll(() => rows(widgets)).toEqual(draftRows);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)).toEqual(original);
  await button('Edit sections').click();
  await expect(button('Full width for Best quiz scores')).toHaveAttribute('aria-pressed', 'true');
  await button('Cancel').click();
  await expect.poll(() => rows(widgets)).toEqual(savedRows);
  await button('Customize').click();
  await button('Full-size preview').click();
  await page.locator('.page [data-widget="mastery"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: info.outputPath('matching-preview.png'), animations: 'disabled' });
  const before = await dimensions(widgets);
  await button('Save layout').click();
  await expect(scoreCard).toBeVisible();
  const after = await dimensions(widgets);
  expect(after.map(t => [t.id, t.width, t.y - after[0].y])).toEqual(before.map(t => [t.id, t.width, t.y - before[0].y]));
  await page.locator('.page [data-widget="mastery"]').evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: info.outputPath('matching-saved.png'), animations: 'disabled' });
  await button('Customize').click();
  await button('Hide Best quiz scores').click();
  await button('Save layout').click();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Module mastery' })).toBeVisible();
  await expect(scoreCard).toHaveCount(0);
});

test('dragging dashboard cards, editor handles and preview tiles reorders the draft only', async ({ page, request }, info) => {
  test.setTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const registration = await request.post('/api/auth/register', { data: {
    name: 'Elena', email: 'drag-' + info.project.name + '-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x',
  } });
  expect(registration.ok()).toBeTruthy();
  const { user, token } = await registration.json();
  const headers = { Authorization: 'Bearer ' + token };
  const imported = await request.post('/api/users/' + user.id + '/import', { headers, data: { plans: [{
    title: 'Learning astronomy', topic: 'The sky', autoWrite: false, modules: [{ title: 'Stars', lessons: [{ title: 'The Sun' }] }],
  }] } });
  expect(imported.ok()).toBeTruthy();
  const key = 'lwa:dashboard:' + user.id;
  const original = ['community', 'week', 'achievements', 'today', 'coach', 'mastery', 'courses', 'activity']
    .map(id => ({ id, hidden: id === 'week', wide: id === 'courses' }));
  await page.addInitScript(({ token, original, key }) => {
    localStorage.setItem('authToken', token);
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(original));
  }, { token, original, key });
  await page.goto('/');
  const cards = page.locator('.dashboard-cards > [data-widget]');
  const list = page.locator('.layout-list li');
  const model = page.locator('.layout-model [data-widget]');
  const button = name => page.getByRole('button', { name, exact: true });
  await expect(cards.first()).toHaveAttribute('data-widget', 'community');
  await expect(page.getByRole('region', { name: 'Study activity' })).toBeVisible();
  const phone = info.project.name === 'phone';
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const start = async (handle, dest) => {
    await handle.hover({ trial: true }); // Wait for the dialog animation before measuring the grip.
    const [a, b] = await Promise.all([handle.boundingBox(), dest.boundingBox()]);
    const x = a.x + a.width / 2, y = a.y + a.height / 2;
    const dx = b.x + b.width / 2, dy = b.y + Math.min(b.height / 2, 48);
    if (phone) {
      await touch('touchStart', x, y);
      await touch('touchMove', dx, dy);
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(dx, dy, { steps: 8 });
    }
    await expect(page.locator('.dash-drag-label')).toBeVisible();
  };
  const release = () => phone ? touch('touchEnd') : page.mouse.up();
  await start(cards.first().locator('.card-grip'), cards.nth(1));
  await expect(cards.first()).toHaveAttribute('data-widget', 'achievements');
  await page.screenshot({ path: info.outputPath('drag-cards.png'), animations: 'disabled' });
  await release();
  await expect(button('Save layout')).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)).toEqual(original);
  await button('Save layout').click();
  await page.reload();
  await expect(cards.first()).toHaveAttribute('data-widget', 'achievements');
  expect((await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)).slice(0, 3).map(t => t.id))
    .toEqual(['achievements', 'week', 'community']);
  await button('Customize').click();
  await start(list.first().locator('.list-grip'), list.nth(2));
  await expect(list.first()).toHaveAttribute('data-widget', 'week');
  await expect(model.first()).toHaveAttribute('data-widget', 'community');
  await page.screenshot({ path: info.outputPath('drag-editor.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await release();
  await expect(list.first()).toHaveAttribute('data-widget', 'achievements');
  if (phone) {
    const panel = page.locator('.layout-list');
    const box = await panel.boundingBox();
    const first = await list.first().locator('.list-grip').boundingBox();
    await touch('touchStart', first.x + first.width / 2, first.y + first.height / 2);
    await touch('touchMove', box.x + 40, box.y + box.height - 6);
    await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(100);
    await touch('touchEnd');
    await expect(list.first()).toHaveAttribute('data-widget', 'week');
    await button('Cancel').click();
    await button('Customize').click();
  }
  if (phone) await button('Preview').click();
  await start(model.first().locator('button'), model.nth(1));
  await expect(model.first()).toHaveAttribute('data-widget', 'community');
  await release();
  await button('Full-size preview').click();
  await expect(cards.first()).toHaveAttribute('data-widget', 'community');
  await button('Cancel').click();
  await expect(cards.first()).toHaveAttribute('data-widget', 'achievements');
  const grip = cards.first().locator('.card-grip');
  await grip.focus();
  await page.keyboard.press('ArrowDown');
  await expect(cards.first()).toHaveAttribute('data-widget', 'community');
  await expect(cards.nth(1).locator('.card-grip')).toBeFocused();
  await button('Cancel').click();
  await expect(cards.first()).toHaveAttribute('data-widget', 'achievements');
  expect(errors).toEqual([]);
});
