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
  // A taller neighboring widget stretches the card. Keep the header at its top padding.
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
  await button('Hide Community').click();
  await button('Move Daily goal and week up').click();
  await button('Full width for Daily goal and week').click();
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
