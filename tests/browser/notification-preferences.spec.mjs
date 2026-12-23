/* global document, process, localStorage */
import { expect, test } from '@playwright/test';

test('bell preferences open the alert switches, including from within Settings', async ({ page }) => {
  const login = await page.request.post('/api/auth/login', {
    data: { email: process.env.LWA_LEARNER_EMAIL, password: process.env.LWA_LEARNER_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  await page.addInitScript(token => localStorage.setItem('authToken', token), (await login.json()).token);
  await page.goto('/');

  const panel = page.getByRole('region', { name: 'Notification Center alerts' });
  const inbox = panel.getByRole('switch', { name: /Inbox messages/ });
  const audio = page.getByRole('tab', { name: /Audio & Alerts/ });
  const openPreferences = async () => {
    await page.getByRole('button', { name: /^Notifications/ }).click();
    const menu = page.getByLabel('Notification center', { exact: true });
    await menu.getByRole('button', { name: 'Preferences' }).click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/\/settings#alerts$/);
    await expect(audio).toHaveAttribute('aria-selected', 'true');
    await expect(panel.getByRole('heading')).toBeInViewport();
    await expect(inbox).toBeInViewport();
    await expect(panel).toBeFocused();
  };

  await openPreferences();
  await expect(audio).toContainText('9/9');
  await inbox.click();
  await expect(audio).toContainText('8/9');
  await page.reload();
  await expect(inbox).toBeInViewport();
  await expect(inbox).not.toBeChecked();

  // The same URL needs to bring the user back after they scroll away.
  await audio.scrollIntoViewIfNeeded();
  await openPreferences();
  const general = page.getByRole('tab', { name: 'General & Reading' });
  await general.click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(panel).toBeHidden();
  await openPreferences();
  await expect(inbox).not.toBeChecked();

  await page.goto('/settings#reminders');
  await expect(page.getByRole('heading', { name: 'Daily study reminders' })).toBeInViewport();
  await page.goto('/settings');
  await expect(general).toHaveAttribute('aria-selected', 'true');
});

test('read controls, search and filters keep the bell in sync across tabs', async ({ page, context }, info) => {
  const login = await page.request.post('/api/auth/login', {
    data: { email: process.env.LWA_LEARNER_EMAIL, password: process.env.LWA_LEARNER_PASSWORD },
  });
  expect(login.ok()).toBeTruthy();
  await context.addInitScript(token => localStorage.setItem('authToken', token), (await login.json()).token);
  const now = Date.now();
  const items = [
    { kind: 'invitation', title: 'Course invitation from Alex', body: 'Collaborate on “Rust programming from scratch”.', to: '/invitations' },
    { kind: 'forum_mention', title: 'Robin mentioned you', body: 'How would you explain borrowing to a beginner?', to: '/forum' },
    { kind: 'review', title: '8 items ready for review', body: 'Practice the concepts you studied yesterday.', to: '/review' },
    { kind: 'dm', title: 'Upcoming Meet: Study group', body: 'Hosted by Taylor', to: '/live-chat' },
    { kind: 'planner', title: 'Tomorrow’s target', body: 'Finish the ownership module.', to: '/planner' },
  ].map((item, i) => ({ ...item, id: String(i), createdAt: now + (i === 3 ? 120 : -10 * i) * 60000 }));
  await context.route('**/api/notifications', route => route.fulfill({ json: items }));
  await context.route('**/api/invitations', route => route.fulfill({ json: [{ id: 'pending' }] }));
  const other = await context.newPage();
  await Promise.all([page.goto('/'), other.goto('/')]);
  const bell = page.getByRole('button', { name: /^Notifications/ });
  const panel = page.getByLabel('Notification center', { exact: true });
  const button = name => panel.getByRole('button', { name, exact: true });
  const count = async n => {
    const label = n ? `Notifications, ${n} unread` : 'Notifications';
    await expect(bell).toHaveAccessibleName(label);
    await expect(other.getByRole('button', { name: label, exact: true })).toBeVisible();
  };
  await count(5);
  await page.bringToFront();
  await page.evaluate(([theme, accent]) => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.accent = accent;
  }, { desktop: ['dark', 'teal'], laptop: ['light', 'blue'], phone: ['mixed', 'purple'] }[info.project.name]);
  await bell.click();
  await expect(panel.getByText(/^In [12]h$/)).toBeVisible();
  await expect(button('Preferences')).toBeInViewport();
  await panel.screenshot({ path: info.outputPath('center.png') });
  await button('Mark as read — Course invitation from Alex').click();
  await count(4);
  await button('Mark all read').click();
  await count(0);
  await button('Undo').click();
  await count(4);
  await button('Search notifications').click();
  const search = panel.getByRole('searchbox');
  await search.fill('BORROWING');
  await expect(panel.getByText('Robin mentioned you')).toBeVisible();
  await expect(panel.getByText('8 items ready for review')).toBeHidden();
  await panel.getByText('Study', { exact: true }).click();
  await expect(panel.getByText('No matching alerts')).toBeVisible();
  await button('Show all alerts').click();
  await button('Mark as unread — Course invitation from Alex').click();
  await count(5);
  await button('Mark all read').click();
  await button('Close notifications').click();
  await page.reload();
  await bell.click();
  await expect(panel.getByText('0 unread · 5 total')).toBeVisible();
  await panel.getByText('Unread', { exact: true }).click();
  await expect(panel.getByText('All caught up')).toBeVisible();
  await other.close();
});
