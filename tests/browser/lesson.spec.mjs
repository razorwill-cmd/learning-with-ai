/* global document, getComputedStyle, localStorage */
import { expect, test } from '@playwright/test';

// A long lesson: nothing cut off or hidden under the lesson bar, no sideways scroll, no page errors.
test('a long lesson fits the screen', async ({ page, request }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const reg = await request.post('/api/auth/register', { data: { name: 'Sam', email: `smoketest-pw-${Date.now()}@example.invalid`, password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { token, user } = await reg.json();
  const headers = { Authorization: `Bearer ${token}` };
  const sources = Array.from({ length: 8 }, (_, i) => ({ title: `A fairly long page title number ${i + 1}`, url: `https://example.com/${i}` }));
  const contentParts = Array.from({ length: 12 }, (_, i) => ({ type: 'explanation', header: `Step ${i + 1}: Evaluate the model`, content: 'Text about the step. '.repeat(25), sources: [1, 3] }));
  const lessons = Array.from({ length: 8 }, (_, i) => ({ title: `Lesson ${i + 1}`, concepts: ['Collect data', 'Train and evaluate', 'Limits of models'], contentParts, sources }));
  await request.post(`/api/users/${user.id}/import`, { headers, data: { plans: [{ topic: 'AI', title: 'Training Models', autoWrite: false, modules: [{ title: 'Big Picture', lessons }] }] } });
  const [plan] = await (await request.get(`/api/users/${user.id}/plans`, { headers })).json();
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  await page.goto(`/plans/${plan.id}/lessons/${plan.modules[0].lessons[0].id}`);
  await expect(page.getByRole('heading', { name: 'Lesson 1', exact: true })).toBeVisible();
  const { width, height } = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const finish = page.getByRole('button', { name: 'Finish and continue' });
  await expect(finish).toBeInViewport(); // pinned to the bottom at every size
  if (width >= 1024) {
    const toc = await page.getByRole('navigation', { name: 'On this page' }).boundingBox();
    expect(toc.y + toc.height).toBeLessThanOrEqual(height);
  }
  const last = page.getByRole('region', { name: 'Sources' }).getByRole('link').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  // ...and not hidden under the pinned lesson bar.
  expect(await last.evaluate(a => { const r = a.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return a === top || a.contains(top); })).toBe(true);
  // A bookmarked lesson is also an entry point. Returning home should resume it even when earlier lessons are unfinished.
  const later = plan.modules[0].lessons[3];
  const laterPath = `/plans/${plan.id}/lessons/${later.id}`;
  await page.goto(laterPath);
  await expect(page.getByRole('heading', { name: later.title, exact: true })).toBeVisible();
  await page.goto('/');
  const card = page.getByRole('region', { name: 'Current plan' });
  await expect(card.getByText(later.title, { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Continue learning' }).click();
  await expect(page).toHaveURL(new RegExp(laterPath + '$'));
  expect(errors).toEqual([]);
});

test('reader searches sections and activities, saves concepts and navigates a module', async ({ page, request }, info) => {
  test.setTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const reg = await request.post('/api/auth/register', { data: { name: 'Elena', email: 'reader-' + info.project.name + '-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { token, user } = await reg.json();
  const headers = { Authorization: 'Bearer ' + token };
  const titles = ['A sticky note on a jar', 'What is a variable?', 'Where do Rust programs start?', 'Creating your first variable with let',
    'Walking through an example', 'Printing a value with println!', 'Reading a program line by line', 'Using more than one placeholder',
    'What the program prints', 'Choosing names', 'The snake_case convention', 'Names that start with an underscore', 'Variables cannot be changed yet',
    'Reassignment and shadowing', 'Comments for humans', 'Tracing the commented program', 'Common mistakes at a glance', 'Putting it all together',
    'Expected output and a final check', 'Recap', 'Practice task and what comes next'];
  const contentParts = titles.map((header, i) => ({ type: 'explanation', header, content: i === 0
    ? 'Imagine you are baking. There is a jar on the counter, and you stick a label on it that says `sugar`. From then on, when a recipe says “add the sugar,” you know which jar to reach for.\n\nA computer program also needs a way to name the information it uses. In Rust, **a variable** gives a value a name. You can use that name whenever you need the value.\n\nIn this lesson you will learn how to:\n\n- Create a variable with the `let` keyword\n- Choose a clear name\n- Print a value using `println!`'
    : 'A variable gives a name to a value. Use that name to refer to the value later in your program. '.repeat(5) }));
  contentParts.splice(4, 0, { type: 'explanation', header: 'Try it: Label a jar', content: 'Name a variable that holds the amount of sugar. '.repeat(12) });
  const lessons = ['What Is a Variable? Introducing let Bindings', 'Immutability and Mutability', 'Constants and Shadowing',
    'Integer Types', 'Floating-Point Numbers', 'Booleans', 'Characters and Strings', 'Tuples and Arrays'].map((title, i) => ({
    title, completed: i < 2, description: 'Learn how to name a value in Rust with the let keyword and print it to the screen.',
    concepts: ['Variable as a named storage location', 'The let keyword', 'Naming rules and snake_case', 'Printing with println!', 'Comments'],
    contentParts: i === 0 ? contentParts : contentParts.slice(0, 1),
  }));
  const imported = await request.post('/api/users/' + user.id + '/import', { headers, data: { plans: [{
    title: 'Rust Programming from Scratch', topic: 'Rust', autoWrite: false, modules: [
      { title: 'Getting started with Rust', quizPassed: true, lessons: [{ ...lessons[1], title: 'Hello world' }] },
      { title: 'Variables, Data Types, and Basic Operations', lessons },
    ],
  }] } });
  expect(imported.ok()).toBeTruthy();
  const [plan] = await (await request.get('/api/users/' + user.id + '/plans', { headers })).json();
  const path = i => '/plans/' + plan.id + '/lessons/' + plan.modules[1].lessons[i].id;
  await page.addInitScript(t => {
    localStorage.setItem('authToken', t);
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('accent', 'teal');
  }, token);
  // Exercise the full toolbar even on test hosts without the optional video renderer.
  await page.route('**/api/explainer/status', route => route.fulfill({ json: { available: true } }));
  await page.goto(path(0), { waitUntil: 'networkidle' });
  const phone = page.viewportSize().width < 1024;
  const reader = page.locator('.lesson-reader');
  const tools = reader.getByRole('group', { name: 'Lesson tools' });
  const nav = reader.getByRole('navigation', { name: 'Lesson navigation' });
  const take = name => page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  const find = page.getByRole('searchbox', { name: 'Find a section' });
  const openIndex = async () => { if (phone) await nav.getByRole('button', { name: /On this page/ }).click(); };
  await expect(reader.locator('h1')).toHaveText(lessons[0].title);
  await expect(reader.locator('.lesson-meta')).toContainText('21 sections');
  await expect(tools.getByRole('button', { name: 'Explainer video' })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Next lesson' })).toBeInViewport();
  await take('lesson-reader');
  for (const theme of ['light', 'mixed', 'dark']) {
    for (const accent of ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'graphite', 'teal']) {
      const sizes = await reader.evaluate((el, [theme, accent]) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.accent = accent;
        const style = getComputedStyle(el.querySelector('.lesson-art'));
        const tint = 'rgb(' + style.getPropertyValue('--accent').trim().split(/\s+/).join(', ') + ')';
        return [el.querySelector('.page').scrollWidth <= el.querySelector('.page').clientWidth + 1, style.color === tint];
      }, [theme, accent]);
      expect(sizes, theme + ' ' + accent).toEqual([true, true]);
    }
    if (theme === 'light') await take('lesson-light');
  }
  const lessonsButton = tools.getByRole('button', { name: /Lessons/ });
  await lessonsButton.click();
  const drawer = page.getByRole('dialog', { name: 'Lessons in this module' });
  await expect(drawer.getByRole('button', { name: /Integer Types/ })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(lessonsButton).toBeFocused();
  await tools.getByRole('button', { name: 'Export' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Markdown' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.md$/);
  await tools.getByRole('button', { name: /Reading/ }).click();
  await page.getByText('Narrow', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-read-width', 'narrow');
  await page.keyboard.press('Escape');
  if (phone) await reader.getByRole('button', { name: 'Show 5' }).click();
  await reader.getByRole('button', { name: /The let keyword.*Save as flashcard/ }).click();
  await expect(reader.getByRole('button', { name: /The let keyword.*Flashcard saved/ })).toBeDisabled();
  const deck = await (await request.get('/api/flashcards', { headers })).json();
  expect(deck.cards.filter(c => c.front === 'The let keyword')).toHaveLength(1);
  await openIndex();
  await find.fill('no such section');
  await expect(page.getByText('No matching sections or activities')).toBeVisible();
  await find.fill('label a jar');
  await take('lesson-search');
  await page.getByRole('button', { name: /Label a jar/ }).click();
  await expect(reader.locator('#part-4 h2')).toBeFocused();
  await expect(reader.locator('#part-4 h2')).toBeInViewport();
  await openIndex();
  await expect(find).toHaveValue('');
  await find.fill('Recap');
  await page.getByRole('button', { name: /Recap/ }).click();
  await expect(reader.locator('#part-20 h2')).toBeInViewport();
  if (!phone) {
    await reader.getByRole('button', { name: 'Check yourself' }).click();
    await expect(reader.locator('#lesson-check')).toBeInViewport();
    await reader.getByRole('button', { name: 'Top', exact: true }).click();
    await expect(reader.locator('h1')).toBeInViewport();
  }
  await nav.getByRole('button', { name: 'Next lesson' }).click();
  await expect(page).toHaveURL(new RegExp(path(1) + '$'));
  await expect(reader.getByRole('navigation', { name: 'On this page' })).toHaveCount(0);
  if (info.project.name === 'desktop') {
    await tools.getByRole('button', { name: 'Export' }).click();
    const pdf = page.waitForEvent('download', { timeout: 12000 });
    await page.getByRole('button', { name: 'PDF', exact: true }).click();
    expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);
  }
  await nav.getByRole('button', { name: 'Previous lesson' }).click();
  await expect(page).toHaveURL(new RegExp(path(0) + '$'));
  await expect(reader.locator('h1')).toBeInViewport();
  expect(errors).toEqual([]);
});

test('the last lesson keeps all three navigation controls accessible on a narrow phone', async ({ page, request }, info) => {
  test.skip(info.project.name !== 'phone', 'Small screen layout');
  await page.setViewportSize({ width: 320, height: 640 });
  const reg = await request.post('/api/auth/register', { data: { name: 'Sam', email: 'small-reader-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x' } });
  expect(reg.ok()).toBeTruthy();
  const { token, user } = await reg.json();
  const headers = { Authorization: 'Bearer ' + token };
  const lessons = ['Variables', 'Naming'].map((title, i) => ({
    title, completed: i === 0, concepts: ['snake_case', 'A'.repeat(80)],
    contentParts: ['Naming conventions', 'An example'].map(header => ({ type: 'explanation', header, content: 'Name the value.' })),
  }));
  const saved = await request.post('/api/users/' + user.id + '/import', { headers, data: { plans: [{
    title: 'Naming in Rust', topic: 'Rust', autoWrite: false, modules: [{ title: 'Introduction', lessons }],
  }] } });
  expect(saved.ok()).toBeTruthy();
  const [plan] = await (await request.get('/api/users/' + user.id + '/plans', { headers })).json();
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  await page.goto('/plans/' + plan.id + '/lessons/' + plan.modules[0].lessons[1].id);
  await page.getByRole('button', { name: 'Show 2' }).click();
  const nav = page.getByRole('navigation', { name: 'Lesson navigation' });
  for (const name of [/On this page/, 'Previous lesson', 'Finish and take the quiz']) {
    const button = nav.getByRole('button', { name });
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click({ trial: true });
    expect(await button.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  expect(await page.locator('.lesson-reader .page').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
