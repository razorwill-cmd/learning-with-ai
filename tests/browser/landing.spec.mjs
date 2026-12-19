import { expect, test } from '@playwright/test';

test('the landing banner and glass icon follow Appearance', async ({ page }) => {
  await page.goto('/');
  const hero = page.getByRole('region', { name: /Turn anything/ });
  await expect(hero).toBeVisible();
  // Appearance hides the page from accessibility queries while the modal is open.
  const artwork = page.locator('.course-steps');
  const logo = page.locator('header[data-shell="public"] svg:has(use[href="/icon.svg#steps"])');
  await expect(artwork).toBeVisible();
  await expect.poll(() => logo.locator('use').evaluate(el => el.getBBox().width)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Appearance' }).click();
  const dialog = page.getByRole('dialog', { name: 'Appearance' });
  for (const mode of ['light', 'dark', 'mixed']) {
    await dialog.locator(`[data-value="${mode}"]`).click();
    const variant = mode === 'dark' ? 'dark' : 'light';
    await expect(artwork).toHaveCSS('background-image', new RegExp('course-steps-' + variant));
    await artwork.evaluate(async el => {
      const img = new Image();
      img.src = getComputedStyle(el).backgroundImage.match(/url\("([^"]+)"\)/)[1];
      await img.decode();
    });
    const tints = new Set();
    for (const swatch of await dialog.locator('[data-swatch]').all()) {
      await swatch.click();
      const state = await artwork.evaluate(el => {
        const style = getComputedStyle(el);
        const mark = document.querySelector('header[data-shell="public"] svg');
        const accent = node => 'rgb(' + getComputedStyle(node).getPropertyValue('--accent').trim().split(/\s+/).join(', ') + ')';
        return {
          tint: accent(el),
          applied: style.backgroundImage.includes(accent(el)),
          logoColor: accent(mark),
        };
      });
      expect(state.applied).toBe(true);
      await expect(logo).toHaveCSS('color', state.logoColor);
      tints.add(state.tint);
    }
    expect(tints.size).toBe(10);
  }
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('tab', { name: 'Mastery' }).click();
  await expect(page.getByRole('tab', { name: 'Mastery' })).toHaveAttribute('aria-selected', 'true');
  for (const width of [320, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => hero.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const buttons = await hero.getByRole('button').evaluateAll(nodes => nodes.map(node => node.offsetTop));
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toBe(buttons[1]);
  }
  await hero.getByRole('button', { name: 'Create your first course' }).click();
  await expect(page.locator('#email-register')).toBeVisible();
});
