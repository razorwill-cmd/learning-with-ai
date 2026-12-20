/* global document, getComputedStyle, localStorage, window, Event */
import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('top bar, plan switcher and compact navigation stay usable across themes', async ({ page, request }, info) => {
  test.setTimeout(60000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const mobile = page.viewportSize().width < 1024;
  const register = await request.post('/api/auth/register', { data: {
    name: 'Elena', email: 'nav-' + Date.now() + '@example.invalid', password: 'Long-pass-123!x',
  } });
  expect(register.ok()).toBeTruthy();
  const { user, token } = await register.json();
  const headers = { Authorization: 'Bearer ' + token };
  const plans = ['Astronomy essentials', 'Landscape photography', 'Modern architecture and the history of urban design'].map((title, i) => ({
    title, topic: title, autoWrite: false,
    modules: [{ title: 'Introduction', lessons: ['Getting started', 'First steps'].map((title, j) => ({
      title, completed: i === 0 && j === 0, contentParts: [{ type: 'explanation', content: 'Lesson text.' }],
    })) }],
  }));
  const imported = await request.post('/api/users/' + user.id + '/import', { headers, data: { plans } });
  expect(imported.ok()).toBeTruthy();
  const saved = await (await request.get('/api/users/' + user.id + '/plans', { headers })).json();
  const second = saved.find(p => p.title === plans[1].title);
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);
  await page.goto('/', { waitUntil: 'networkidle' });
  const bar = page.locator('[data-shell="bar"]');
  const menu = page.getByRole('navigation', { name: 'Main' });
  const toggle = bar.getByRole('button', { name: 'Show or hide the menu' });
  const openDrawer = async () => {
    if (mobile) {
      await expect(menu).toHaveCount(0);
      await toggle.click();
    }
    await expect(menu).toBeVisible();
  };
  const screenshot = name => page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  const checkBar = async () => {
    expect(await bar.evaluate(el => {
      const buttons = [...el.querySelectorAll('button,a')].filter(b => b.offsetWidth);
      return buttons.filter((b,i) => {
        const r = b.getBoundingClientRect();
        return r.left < el.getBoundingClientRect().left - 1 || r.right > window.innerWidth + 1 ||
          (i > 0 && buttons[i-1].getBoundingClientRect().right > r.left + 1);
      }).map(b => b.getAttribute('aria-label'));
    })).toEqual([]);
  };
  await expect(bar.getByRole('button', { name: 'Messages' })).toBeVisible();
  await bar.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible();
  await page.keyboard.press('Escape');
  const install = bar.getByRole('button', { name: 'Install app' });
  await install.click();
  const help = page.getByRole('dialog', { name: 'Install app' });
  await expect(help).toContainText('Add to Home Screen');
  await help.getByRole('button', { name: 'Done' }).click();
  await openDrawer();
  const current = menu.getByRole('link', { name: 'Current plan' });
  const switcher = menu.getByRole('button', { name: 'Switch plan' });
  await expect(current).toContainText('Astronomy essentials');
  await expect(current).toContainText('45%');
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
  for (const theme of ['light','mixed','dark']) for (const accent of ['blue','indigo','purple','pink','red','orange','yellow','green','graphite','teal']) {
    const metrics = await page.evaluate(([theme, accent]) => {
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.accent = accent;
      const nav = document.querySelector('.nav-pages');
      const bar = document.querySelector('.nav-bar');
      return [nav.scrollWidth - nav.clientWidth, bar.scrollWidth - bar.clientWidth,
        getComputedStyle(nav).getPropertyValue('--accent') === getComputedStyle(bar).getPropertyValue('--accent')];
    }, [theme,accent]);
    expect(metrics, theme + ' ' + accent).toEqual([0,0,true]);
  }
  await checkBar();
  await screenshot('navigation');
  await switcher.click();
  const next = page.getByRole('menuitem', { name: /Landscape photography/ });
  await expect(next).toBeInViewport();
  await screenshot('plans');
  await next.click();
  await expect(page).toHaveURL(new RegExp('/plans/' + second.id + '$'));
  await openDrawer();
  await expect(current).toContainText('Landscape photography');
  await expect(current).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'Home', exact: true }).click();
  await openDrawer();
  await expect(current).toContainText('Landscape photography');
  if (mobile) {
    await page.getByRole('button', { name: 'Close menu' }).click();
    await expect(menu).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 640 });
  } else {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toHaveCSS('overflow-y','auto');
    await screenshot('compact');
    await switcher.click();
    await expect(next).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+b');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(bar.getByRole('status')).toHaveText('Offline mode');
  await checkBar();
  await page.evaluate(() => {
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), {
      prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'accepted' }),
    }));
  });
  await install.click();
  await expect(install).toHaveCount(0);
  await openDrawer();
  await menu.getByRole('link', { name: 'New plan' }).click();
  await expect(page).toHaveURL(/\/start$/);
  expect(errors).toEqual([]);
});
