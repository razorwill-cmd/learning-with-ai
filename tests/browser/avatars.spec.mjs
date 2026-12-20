import { expect, test } from '@playwright/test';

// Forum posts, replies and Live Meet chat show each person's avatar as it is now, not the one they had when they
// wrote. The pinned threads, which the app itself writes as "Admin", show the first admin's. Uses the admin and
// learner tests/browser/run.sh signs up (the admin is the site's first admin) and puts both avatars back.
const REQUEST_POST = 'static-request-post';
const SHARE_POST = 'static-share-plan-post';

// One API client per person: the session cookie a sign-in sets would win over another person's token.
const signIn = async (playwright, baseURL, email, password) => {
  const api = await playwright.request.newContext({ baseURL });
  const res = await api.post('/api/auth/login', { data: { email, password } });
  expect(res.ok(), `sign-in as ${email}`).toBeTruthy();
  const { token, user } = await res.json();
  return { api, token, user };
};

// The avatar drawn beside a piece of text: the first one in the smallest box that holds both.
const avatarBeside = (page, text) =>
  page.locator('div, article', { has: page.getByText(text) }).filter({ has: page.locator('svg[data-avatar]') }).last().locator('svg[data-avatar]').first();

test("posts show their author's current avatar, and the pinned threads the first admin's", async ({ page, playwright, baseURL }) => {
  const env = process.env;
  expect(env.LWA_ADMIN_EMAIL && env.LWA_LEARNER_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const admin = await signIn(playwright, baseURL, env.LWA_ADMIN_EMAIL, env.LWA_ADMIN_PASSWORD);
  const learner = await signIn(playwright, baseURL, env.LWA_LEARNER_EMAIL, env.LWA_LEARNER_PASSWORD);
  const run = Date.now();
  const reply = `PW ${run} avatar reply`;
  const said = `PW ${run} avatar chat`;
  const adminNew = admin.user.avatar === 'avatar05' ? 'avatar06' : 'avatar05';
  const learnerNew = learner.user.avatar === 'avatar07' ? 'avatar08' : 'avatar07';
  const setAvatar = (who, avatar) => who.api.put(`/api/users/${who.user.id}`, { data: { avatar } });
  try {
    // Written with the old avatars, then both people pick new ones.
    expect((await learner.api.post(`/api/forum/posts/${REQUEST_POST}/comments`, { data: { content: reply } })).status(), 'reply').toBe(201);
    expect((await admin.api.post('/api/chat/live', { data: { content: said } })).status(), 'chat message').toBe(201);
    expect((await setAvatar(learner, learnerNew)).ok(), 'learner avatar').toBeTruthy();
    expect((await setAvatar(admin, adminNew)).ok(), 'admin avatar').toBeTruthy();

    const comments = await (await learner.api.get(`/api/forum/posts/${REQUEST_POST}/comments`)).json();
    expect(comments.find(c => c.content === reply)?.userAvatar, "a reply shows its author's avatar as it is now").toBe(learnerNew);
    const chat = await (await admin.api.get('/api/chat/live')).json();
    expect(chat.find(m => m.content === said)?.userAvatar, "a chat message shows its author's avatar as it is now").toBe(adminNew);
    const thread = await (await learner.api.get(`/api/forum/posts/${SHARE_POST}`)).json();
    expect(thread.userAvatar, "a pinned thread shows the first admin's avatar").toBe(adminNew);
    expect(thread.userName, 'still signed as Admin').toBe('Admin');
    const pinned = (await (await learner.api.get('/api/forum/posts')).json()).filter(p => p.userId === 'system');
    expect(pinned.length, 'the pinned threads are listed').toBeGreaterThan(0);
    expect(pinned.every(p => p.userAvatar === adminNew), "every pinned thread in the list shows the first admin's avatar").toBeTruthy();

    // A newer admin doesn't take the pinned threads over.
    expect((await admin.api.put(`/api/admin/users/${learner.user.id}/admin`, { data: { isAdmin: true } })).ok(), 'learner made admin').toBeTruthy();
    expect((await (await learner.api.get(`/api/forum/posts/${SHARE_POST}`)).json()).userAvatar, 'a newer admin').toBe(adminNew);

    // What the learner sees in the thread.
    await page.addInitScript(t => localStorage.setItem('authToken', t), learner.token);
    await page.goto(`/forum/${REQUEST_POST}`);
    await expect(avatarBeside(page, reply)).toHaveAttribute('data-avatar', learnerNew);
    await expect(avatarBeside(page, 'Official Thread')).toHaveAttribute('data-avatar', adminNew);
  } finally {
    await admin.api.put(`/api/admin/users/${learner.user.id}/admin`, { data: { isAdmin: false } });
    await setAvatar(learner, learner.user.avatar);
    await setAvatar(admin, admin.user.avatar);
  }
  expect(errors).toEqual([]);
});
