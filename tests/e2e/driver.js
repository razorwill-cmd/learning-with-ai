// Clicks through the app like a user and reports each step in <pre id=r>.
const out = [], F = document.getElementById('f'), doc = () => F.contentDocument, text = () => doc().body.innerText;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, fn) => { for (let i = 0; i < 100; i++) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(100); } throw new Error('timed out: ' + what); };
const btn = s => [...doc().querySelectorAll('button, a, [role=menuitem]')].find(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.getClientRects().length && (b.textContent.trim().includes(s) || (b.getAttribute('aria-label') || '').startsWith(s)));
// A press as a mouse makes it: tabs answer to the button going down and drop-down menus to the pointer, not to click().
const press = e => {
  const w = F.contentWindow, r = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, composed: true, view: w, button: 0, detail: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, ptr = { ...o, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  e.dispatchEvent(new w.PointerEvent('pointermove', ptr)); // (it gets there first: a list ignores a release right where it was opened)
  e.dispatchEvent(new w.PointerEvent('pointerdown', { ...ptr, buttons: 1 }));
  if (e.dispatchEvent(new w.MouseEvent('mousedown', { ...o, buttons: 1 }))) (e.closest('a[href], button, input, select, textarea, [tabindex]') || doc().activeElement)?.focus?.({ preventScroll: true });
  e.dispatchEvent(new w.PointerEvent('pointerup', ptr)); e.dispatchEvent(new w.MouseEvent('mouseup', o)); e.click();
};
const click = async s => { press(await until('button ' + s, () => btn(s))); await sleep(120); };
// A drop-down (the app's Dropdown, a combobox button): open it, read its choices, pick one by its text.
const optionsOf = async e => { press(e); await until('the choices', () => doc().querySelector('[role=listbox] [role=option]')); return [...doc().querySelectorAll('[role=listbox] [role=option]')]; };
const choose = async (e, label) => { const o = (await optionsOf(e)).find(x => x.textContent.includes(label)); if (!o) throw new Error('no choice ' + label); press(o); await until('the list closed', () => !doc().querySelector('[role=listbox] [role=option]')); };
const choices = async e => { const t = (await optionsOf(e)).map(o => o.textContent.trim()); doc().activeElement.dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('the list closed', () => !doc().querySelector('[role=listbox] [role=option]')); return t; };
// An error notice (a toast in a live region, or an alert): it must not be hidden from screen readers.
const notice = t => [...doc().querySelectorAll('[role=alert], [aria-live] [data-sonner-toast][data-type=error]')].find(e => e.textContent.includes(t) && !e.closest('[inert], [aria-hidden=true]'));
// The tutor's message box, in the chat panel or on its page.
const ask = () => doc().querySelector('textarea[aria-label="Message the tutor"]');
// What a screen reader calls an element: its aria-label, or the text its aria-labelledby points to.
const nameOf = e => e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => doc().getElementById(id)?.textContent || '').join(' ').trim();
const dialog = name => [...doc().querySelectorAll('[role=dialog], [role=alertdialog]')].find(d => nameOf(d) === name);
// A modal pop-up: focus is inside, and the app behind is hidden from screen readers, can't be clicked and can't take focus.
const modal = async d => { let last; for (let i = 0; i < 20; i++) { try { return isModal(d); } catch (e) { last = e; await sleep(50); } } throw last; }; // (effects run just after it shows)
const isModal = d => {
  const root = doc().getElementById('root'), style = e => F.contentWindow.getComputedStyle(e);
  if (!d.contains(doc().activeElement)) throw new Error('focus did not move into the pop-up');
  if (d.closest('[inert], [aria-hidden=true]')) throw new Error('the pop-up itself is hidden');
  if (root.hasAttribute('inert')) return;
  // (Around a live region the parts beside it are hidden one by one, so that what it announces is still heard.)
  const heard = [...root.querySelectorAll('button, a, h1, h2, h3, input, textarea')].find(e => e.getClientRects().length && !e.closest('[aria-hidden=true], [aria-live]'));
  if (heard) throw new Error('the page behind is not hidden from screen readers: ' + (nameOf(heard) || heard.textContent).trim().slice(0, 40));
  if (style(root).pointerEvents !== 'none' || style(d).pointerEvents === 'none') throw new Error('the page behind can be clicked');
  const was = doc().activeElement, all = [...root.querySelectorAll('button, a[href], [tabindex="0"]')], behind = all.find(b => !b.disabled && b.getClientRects().length);
  if (!behind) return; // nothing there to reach
  behind.focus(); const kept = d.contains(doc().activeElement); was.focus();
  if (!kept) throw new Error('focus can leave the pop-up for the page behind');
};
// The app is free again once no pop-up is open.
const frozen = () => { const root = doc().getElementById('root'); return root.hasAttribute('inert') || root.getAttribute('aria-hidden') === 'true' || F.contentWindow.getComputedStyle(root).pointerEvents === 'none'; };
const fill = async (sel, v) => { const e = await until('field ' + sel, () => typeof sel === 'string' ? doc().querySelector(sel) : sel()); const P = e.tagName === 'TEXTAREA' ? F.contentWindow.HTMLTextAreaElement : F.contentWindow.HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, v); e.dispatchEvent(new F.contentWindow.Event('input', { bubbles: true })); await sleep(60); };
const see = s => until('text ' + s, () => text().includes(s));
// Finishes a lesson: past its quick review (tests/browser/quick-review.spec.mjs checks that itself), to the next page.
const finishLesson = async press => { const p = at(), skip = () => [...doc().querySelectorAll('[role="dialog"] button')].find(b => b.textContent === 'Skip'); await press(); await until('what comes after the lesson', () => skip() || at() !== p); skip()?.click(); await until('the next page', () => at() !== p); };
// The course setup wizard: step on (Next) until a text shows, or until "Create my course" can be pressed.
const wizardTo = async t => { for (let i = 0; i < 5 && !text().includes(t); i++) { if (btn('Next')) await click('Next'); else await sleep(300); } await see(t); };
const finishWizard = async () => { for (let i = 0; i < 5 && !btn('Create my course'); i++) { if (btn('Next')) await click('Next'); else await sleep(300); } (await until('Create my course', () => btn('Create my course'))).click(); await sleep(120); };
// Settings is in tabs: General & Reading, Audio & Alerts, Account & Privacy, Courses & Data.
const settingsTab = async name => press(await until('settings tab ' + name, () => [...doc().querySelectorAll('[role=tab]')].find(t => t.textContent.trim().startsWith(name))));
const gone = s => until('gone ' + s, () => !text().includes(s));
const at = () => F.contentWindow.location.pathname;
const on = re => until('address ' + re, () => re.test(at()));
// A check that notes its failure and lets the step go on; flush() fails the step with all of them at its end.
let missed = [];
const soft = async (name, fn) => { try { await fn(); } catch (e) { missed.push(name + ': ' + (e && e.message || e)); } };
const flush = () => { const m = missed; missed = []; if (m.length) throw new Error(m.join(' ; ')); };
// The app must never use the browser's own confirm() pop-up: it has its own dialog. Any call is reported as an error.
const noConfirm = () => { errors.push('browser confirm() used'); return true; };
// Answers the app's confirmation dialog by pressing one of its own buttons, then waits for it to close.
const answer = async label => { const d = await until('dialog', () => doc().querySelector('[role=alertdialog]')); [...d.querySelectorAll('button')].find(b => b.textContent.trim() === label).click(); await until('dialog closed', () => !doc().querySelector('[role=alertdialog]')); };
// Accounts. The server keeps the session in an HttpOnly cookie, lwa_session (path /), and reads it before any token.
// To use the app as another account for a while, actAs(token) sets a cookie of the same name for /api only: the browser
// sends the longer path first and the server reads the first one. noAct() drops it, back to the account this browser
// signed in as. The driver's own requests send no cookie (the token in their header names the account), so a sign-up
// or sign-in made by the driver leaves the browser's account alone.
const actAs = token => { document.cookie = `lwa_session=${encodeURIComponent(token)}; path=/api; SameSite=Lax`; };
const noAct = () => { document.cookie = 'lwa_session=; path=/api; max-age=0'; };
{ const plain = window.fetch.bind(window); window.fetch = (u, o = {}) => plain(u, { credentials: 'omit', ...o }); }
const login = (email, o = {}) => fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'longenough1' }), ...o }).then(r => r.json());
let testerToken = ''; // Tester's own token, for the driver's requests as Tester
const visit = async p => { F.contentWindow.location.href = p; await sleep(1500); await until('load', () => doc().readyState === 'complete' && doc().querySelector('main, form')); F.contentWindow.confirm = noConfirm; F.contentWindow.alert = m => errors.push('alert: ' + m); };
const ACCENTS = ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'graphite'];
const errors = [];
// Nothing may spill past the page or out of its card.
const fits = () => { const w = F.clientWidth; const root = doc().documentElement; if (root.scrollWidth > w + 1) throw new Error('page is wider than the window'); for (const p of doc().querySelectorAll('.page')) if (p.scrollWidth > p.clientWidth + 1) throw new Error('sideways scroll'); if (w >= 1000) for (const p of doc().querySelectorAll('.page')) { if (!p.getClientRects().length) continue; const cs = F.contentWindow.getComputedStyle(p), inner = p.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (inner < 600) throw new Error('the page content is squeezed to ' + Math.round(inner) + 'px'); } for (const c of doc().querySelectorAll('.card')) { const r = c.getBoundingClientRect(); for (const x of c.querySelectorAll('a, p, h1, h2, h3, button, li, input')) { if (x.closest('.card') !== c || x.closest('pre, table, .overflow-hidden, .overflow-auto') && !x.closest('.card').contains(x)) continue; const q = x.getBoundingClientRect(); if (q.width && getComputedStyle(x).position !== 'absolute' && q.right > r.right + 2) throw new Error('spills out of its card: ' + x.textContent.slice(0, 40)); } } };
// A column that stays in place must never reach below the window, or its end cannot be seen.
const sticks = () => { for (const x of doc().querySelectorAll('aside')) { const c = F.contentWindow.getComputedStyle(x); const r = x.getBoundingClientRect(); if (r.width && c.position === 'sticky' && r.bottom > F.clientHeight) throw new Error('column is cut off at the bottom: ' + Math.round(r.bottom) + ' of ' + F.clientHeight); } };
// Design rules: no text under 10px (menu labels and badges use 10–11px since 2026-12-06), card corners up to 12px
// (cards carry the shared soft sheen since 3705b6d), no page glow, and one accent-filled action in view at a time:
// a chosen tab or option is a raised key (.seg-on) or a tint (.chip-on), never the accent fill.
const looks = () => {
  const w = F.contentWindow, d = doc();
  for (const e of d.querySelectorAll('body *')) { // dialogs and notices live outside #root
    const s = w.getComputedStyle(e);
    if (!e.getClientRects().length || s.visibility === 'hidden' || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    if (e.closest('svg[aria-hidden="true"]')) continue; // lettering in a decorative graphic (the transcript seal)
    if (parseFloat(s.fontSize) < 10) throw new Error(`text under 10px (${s.fontSize}): ${e.textContent.trim().slice(0, 40)}`);
  }
  for (const c of d.querySelectorAll('.card')) {
    const s = w.getComputedStyle(c);
    if (parseFloat(s.borderTopLeftRadius) > 12) throw new Error('card corners over 12px');
  }
  if (w.getComputedStyle(d.body).backgroundImage !== 'none') throw new Error('page has a background glow');
  for (const h of d.querySelectorAll('#root h1')) if (h.getClientRects().length && !h.closest('.paper') && parseFloat(w.getComputedStyle(h).fontWeight) < 600) throw new Error('heading not bold enough: ' + h.textContent.trim().slice(0, 30));
  // Text in the accent's fill color is hard to read on a page or card; it must use the accent text shade.
  const fill = w.getComputedStyle(d.documentElement).getPropertyValue('--accent').trim(), txt = w.getComputedStyle(d.documentElement).getPropertyValue('--accent-text').trim();
  if (fill !== txt) { const fillRgb = 'rgb(' + fill.split(/\s+/).join(', ') + ')';
    for (const e of d.querySelectorAll('#root *')) { const s = w.getComputedStyle(e);
      if (!e.getClientRects().length || s.visibility === 'hidden' || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      if (s.color === fillRgb) throw new Error('text in the accent fill color (use the accent text shade): ' + e.textContent.trim().slice(0, 30)); } }
  // The accent fills the one main action in view (in the open dialog, if there is one). Not counted: an item marked as
  // chosen (the sidebar's page, a chat channel, the quiz's current question), the tutor chat panel's send, accent swatches.
  const accent = 'rgb(' + fill.split(/\s+/).join(', ') + ')';
  const scope = [...d.querySelectorAll('[role=dialog], [role=alertdialog], dialog[open]')].filter(x => x.getClientRects().length).pop() || d.getElementById('root');
  const inView = r => r.width && r.height && r.bottom > 0 && r.right > 0 && r.top < w.innerHeight && r.left < w.innerWidth;
  const accented = [...scope.querySelectorAll('button, a')].filter(b => inView(b.getBoundingClientRect()) && w.getComputedStyle(b).visibility !== 'hidden'
    && !b.closest('[data-chat], [data-swatch]') && !b.matches('[aria-pressed=true], [aria-selected=true], [aria-checked=true], [aria-current]:not([aria-current=false])')
    && w.getComputedStyle(b).backgroundColor === accent);
  if (accented.length > 1) throw new Error('more than one accent-filled action in view: ' + accented.map(b => b.textContent.trim().slice(0, 30)).join(' | '));
  if (d.querySelector('.seg-on')) shows('.seg-on');
};
// A selected tab or option must stand out from its group in the light theme too.
// A selected tab or option must stand out from its unselected siblings, in either theme: by fill (1.3:1),
// by a ring or border of 2px+ reaching 3:1 against the background, or by fill (1.1:1) plus a bolder label.
const shows = sel => { const w = F.contentWindow, rgb = c => c.match(/[\d.]+/g).map(Number);
  const lum = c => c.slice(0, 3).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  const under = e => { const layers = []; // see-through fills (a segment's 6% grey track) are blended over what is beneath them
    for (let x = e.parentElement; x; x = x.parentElement) { const c = rgb(w.getComputedStyle(x).backgroundColor); if (c.length > 3 && !c[3]) continue; layers.unshift(c); if (c.length < 4 || c[3] >= 1) break; }
    return layers.reduce((b, c) => { const a = c.length > 3 ? c[3] : 1; return c.slice(0, 3).map((v, i) => a * v + (1 - a) * b[i]); }, [255, 255, 255]); };
  const fillOf = e => { const bg = under(e), c = rgb(w.getComputedStyle(e).backgroundColor), a = c.length > 3 ? c[3] : 1; return c.slice(0, 3).map((v, i) => a * v + (1 - a) * bg[i]); };
  const still = doc().createElement('style'); still.textContent = '*{transition:none!important}'; doc().head.append(still); // measure the settled look, not mid-animation
  try { const found = [...doc().querySelectorAll(sel)]; if (!found.length) throw new Error('nothing selected matches ' + sel);
  for (const e of found) { const s = w.getComputedStyle(e), bg = under(e), f = fillOf(e);
    const line = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? rgb(s.outlineColor) : parseFloat(s.borderTopWidth) >= 2 ? rgb(s.borderTopColor) : null;
    const ring = line && ratio(line.slice(0, 3), bg) >= 3;
    for (const o of [...e.parentElement.children].filter(x => x !== e && x.getAttribute('role') === e.getAttribute('role'))) {
      const r = ratio(f, fillOf(o)), bolder = s.fontWeight !== w.getComputedStyle(o).fontWeight;
      if (!(r >= 1.3 || ring || (r >= 1.1 && bolder))) throw new Error(`selected "${e.textContent.trim()}" barely differs from "${o.textContent.trim()}" (${r.toFixed(2)}:1)`); } } } finally { still.remove(); } };
// Waits for running CSS transitions to end (spinners and other endless animations aside), so the design checks see the
// settled page and not, say, a sidebar link still fading out of its accent background.
const settle = () => until('transitions settle', () => !doc().getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity)).catch(() => undefined);
const step = async (name, fn) => { missed = []; try { await fn(); await settle(); fits(); looks(); out.push('PASS ' + name); } catch (e) { out.push('FAIL ' + name + ' | ' + e.message + (missed.length ? ' ; also: ' + missed.join(' ; ') : '') + ' | screen: ' + (() => { const s = text().replace(/\s+/g, ' '); return s.slice(0, 120) + ' ... ' + s.slice(-200); })()); } document.getElementById('r').textContent = out.join('\n'); };
(async () => {
  localStorage.clear();
  localStorage.setItem('lwa:sidebar-groups', JSON.stringify({ study: true, insights: true, community: true })); // every sidebar group open
  F.src = '/';
  await until('load', () => doc() && btn('Create your first course'));
  F.contentWindow.addEventListener('error', e => errors.push(e.message));
  F.contentWindow.addEventListener('unhandledrejection', e => errors.push('unhandled: ' + (e.reason && e.reason.message)));
  F.contentWindow.alert = m => errors.push('alert: ' + m);
  F.contentWindow.confirm = noConfirm;
  const mail = 'e2e' + Date.now() + Math.floor(Math.random() * 1e6) + '@example.invalid';
  await step('the front page shows what the app does', async () => {
    const want = ['Run Python & JavaScript', 'Highlights, margin notes', 'Teach it back', 'Weak spots & unified daily review', 'Install on your phone'];
    for (const t of want) await until('a section: ' + t, () => [...doc().querySelectorAll('h2, h3')].some(x => x.textContent.includes(t)));
    const shots = [...doc().querySelectorAll('img[data-shot]')];
    if (shots.length < want.length) throw new Error('pictures: ' + shots.length);
    for (const img of shots) { img.scrollIntoView(); await until('picture loads: ' + img.alt, () => img.complete && img.naturalWidth > 0); if (!img.alt) throw new Error('a picture has no description'); }
    F.style.width = '390px'; await sleep(300);
    try {
      fits();
      // At phone width the pictures come in smaller copies, not the full-size screenshots.
      await soft('small copies', async () => {
        const old = doc(); F.contentWindow.location.reload(); await until('the front page again', () => doc() !== old && doc().readyState === 'complete' && doc().querySelectorAll('img[data-shot]').length >= want.length);
        for (const img of doc().querySelectorAll('img[data-shot]')) { img.scrollIntoView(); await until('picture loads: ' + img.alt, () => img.complete && img.naturalWidth > 0); if (!/-(720|480)\.webp$/.test(img.currentSrc)) throw new Error('a phone does not load the small copy: ' + img.currentSrc); }
      });
    } finally { F.style.width = ''; await sleep(300); }
    doc().querySelector('#root')?.scrollIntoView(); if (!btn('Create your first course')) throw new Error('no way to sign up from the front page');
    flush();
  });
  await step('register', async () => { await click('Create your first course'); await fill('#name', 'Tester'); await fill('#email-register', mail); await fill('#password-register', 'longenough1'); await fill('#confirm-register', 'longenough1'); doc().querySelector('form').requestSubmit(); await see('Your account is ready'); });
  await step('wrong password message', async () => { await fill('#email', mail); await fill('#password', 'nope12345'); doc().querySelector('form').requestSubmit(); await see('Invalid credentials'); });
  await step('sign in', async () => { await fill('#password', 'longenough1'); doc().querySelector('form').requestSubmit(); await see('Welcome, Tester'); testerToken = (await login(mail)).token; if (!testerToken) throw new Error('no token for Tester'); });
  await step('the look survives a reload', async () => {
    const ls = () => F.contentWindow.localStorage, root = () => doc().documentElement, here = at(); // fresh after each reload
    try {
      ls().setItem('theme', 'dark'); ls().setItem('accent', 'green'); await visit(here);
      if (root().dataset.theme !== 'dark' || root().dataset.accent !== 'green') throw new Error('not kept: ' + root().dataset.theme + '/' + root().dataset.accent);
      if (doc().querySelector('meta[name=color-scheme]')?.content !== 'dark') throw new Error('color-scheme meta does not follow the mode');
      ls().setItem('theme', 'system'); ls().setItem('accent', 'neon'); await visit(here);
      if (root().dataset.theme !== 'light' || root().dataset.accent !== 'blue') throw new Error('bad values not reset: ' + root().dataset.theme + '/' + root().dataset.accent);
      // A plain blocking script runs while the page is read, before any module script (the app), wherever the build puts them.
      const html = await (await fetch('/')).text();
      if (!/<script src="\/theme\.js"><\/script>/.test(html)) throw new Error('theme.js must be a plain blocking script');
    } finally { ls().removeItem('theme'); ls().removeItem('accent'); await visit(here); }
  });
  await step('appearance pop-up', async () => {
    const root = () => doc().documentElement, esc = () => doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    if (doc().querySelector('button[aria-label=Appearance]').getAttribute('aria-haspopup') !== 'dialog') throw new Error('Appearance button does not announce a dialog');
    await click('Appearance'); const dlg = await until('dialog', () => dialog('Appearance'));
    await modal(dlg);
    [...dlg.querySelectorAll('[role=radio]')].find(r => r.textContent.trim() === 'Dark').click(); await sleep(100);
    if (root().dataset.theme !== 'dark') throw new Error('Dark not applied');
    dlg.querySelector('[data-swatch][aria-label=Purple]').click(); await sleep(100);
    if (root().dataset.accent !== 'purple' || F.contentWindow.localStorage.getItem('accent') !== 'purple') throw new Error('accent not applied or saved');
    for (const m of ['light', 'dark', 'mixed']) for (const a of ACCENTS) { root().dataset.theme = m; root().dataset.accent = a; await sleep(250); shows('[role=dialog] [role=radio][aria-checked=true]'); }
    // Mixed: a dark frame (sidebar and top bar) around light pages, remembered like Light and Dark.
    const mixed = [...dlg.querySelectorAll('[role=radio]')].find(r => r.textContent.trim() === 'Mixed');
    if (!mixed) throw new Error('no Mixed choice');
    if (!/dark sidebar/.test(doc().getElementById(mixed.getAttribute('aria-describedby') || '-')?.textContent || '')) throw new Error('Mixed is not described for screen readers');
    mixed.click(); await sleep(150);
    if (root().dataset.theme !== 'mixed' || F.contentWindow.localStorage.getItem('theme') !== 'mixed') throw new Error('Mixed not applied or saved');
    const lumOf = e => { const c = F.contentWindow.getComputedStyle(e).backgroundColor.match(/[\d.]+/g).map(Number).slice(0, 3).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
    const frame = () => [doc().querySelector('[data-shell=sidebar]'), doc().querySelector('[data-shell=bar]')];
    for (const e of frame()) if (!(lumOf(e) < .05)) throw new Error('the frame is not dark in Mixed: ' + e.dataset.shell);
    if (!(lumOf(doc().body) > .8)) throw new Error('the page is not light in Mixed');
    if (doc().querySelector('meta[name="color-scheme"]').content !== 'light') throw new Error('Mixed pages should be light for the browser');
    // Ten swatches fit the pop-up on a phone.
    F.style.width = '390px'; await sleep(300);
    try { const box = dlg.getBoundingClientRect(); if ([...dlg.querySelectorAll('[data-swatch]')].some(b => b.getBoundingClientRect().right > box.right - 8)) throw new Error('the swatches spill out of the pop-up on a phone'); fits(); }
    finally { F.style.width = ''; await sleep(300); }
    const sw = dlg.querySelector('[data-swatch][aria-checked=true]'), look = () => { const c = F.contentWindow.getComputedStyle(sw); return c.outline + '|' + c.boxShadow; };
    // Keyboard focus must show on a swatch: a :focus-visible rule of its own (beyond the page-wide outline, which the
    // selected swatch's ring overrides) that draws a ring or outline.
    const own = []; const walkF = list => { for (const r of list) { if (r.cssRules && !r.selectorText) { walkF(r.cssRules); continue; }
      if (!r.selectorText || !r.selectorText.includes(':focus-visible') || r.selectorText.trim().startsWith('*')) continue;
      try { if (sw.matches(r.selectorText.replace(/:focus-visible/g, '')) && /shadow|outline|ring/.test(r.cssText)) own.push(r.selectorText); } catch (e) { /* not a plain selector */ } } };
    for (const sh of doc().styleSheets) { try { walkF(sh.cssRules); } catch (e) { /* not ours */ } }
    if (!own.length) throw new Error('the selected swatch has no keyboard focus style of its own');
    void look;
    esc(); await until('closed', () => !dialog('Appearance'));
    await sleep(50); if (doc().activeElement.getAttribute('aria-label') !== 'Appearance') throw new Error('focus not returned');
    await visit(at()); if (root().dataset.theme !== 'mixed') throw new Error('Mixed is lost on reload: ' + root().dataset.theme);
    // With nothing saved, the pop-up shows what the page shows.
    F.contentWindow.localStorage.removeItem('accent'); root().dataset.accent = 'green'; await click('Appearance');
    const again = await until('dialog', () => dialog('Appearance'));
    if (again.querySelector('[data-swatch][aria-label=Green]').getAttribute('aria-checked') !== 'true') throw new Error('pop-up ignores the look on the page');
    esc(); await until('closed again', () => !dialog('Appearance'));
    F.contentWindow.localStorage.removeItem('theme'); F.contentWindow.localStorage.removeItem('accent'); await visit(at());
  });
  await step('studio colors are readable', async () => {
    const root = doc().documentElement, w = F.contentWindow, keep = [root.dataset.theme, root.dataset.accent];
    const tok = n => w.getComputedStyle(root).getPropertyValue('--' + n).trim().split(/\s+/).map(Number);
    const lum = c => c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
    const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
    const need = (fg, bg, where) => { const r = ratio(tok(fg), tok(bg)); if (!(r >= 4.5)) throw new Error(`${fg} on ${bg} is ${r.toFixed(2)}:1 in ${where}`); };
    const parse = c => c.match(/[\d.]+/g).map(Number);
    const tintOf = (fg, bg, a) => tok(fg).map((v, i) => a * v + (1 - a) * tok(bg)[i]);
    // Focus outlines and borders drawn in the accent, from the app's own stylesheet.
    const focusRules = [], walk = list => { for (const r of list) { if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; } if (!r.selectorText || !/:focus/.test(r.selectorText)) continue;
      for (const prop of ['outline', 'outline-color', 'border-color', '--tw-ring-color']) { const v = r.style.getPropertyValue(prop), m = v && v.match(/rgb\(var\(--accent[\w-]*\)( \/ [^)]+\)?)?\)?/); if (m) focusRules.push([r.selectorText.slice(0, 50), m[0]]); } } };
    for (const sh of doc().styleSheets) { try { walk(sh.cssRules); } catch (e) { /* not ours */ } }
    if (!focusRules.length) throw new Error('no focus styles found');
    const probe = doc().createElement('div'), code = doc().createElement('pre');
    const HLJS = ['comment', 'quote', 'keyword', 'selector-tag', 'section', 'name', 'literal', 'string', 'regexp', 'addition', 'attribute', 'number', 'type', 'variable', 'template-variable', 'built_in', 'title', 'attr', 'symbol', 'meta'];
    code.innerHTML = HLJS.map(k => `<span class="hljs-${k}">x</span>`).join(''); code.style.cssText = 'position:absolute;left:-9999px'; doc().body.append(probe, code);
    const paint = col => { probe.style.cssText = `--tw-ring-opacity:1;--tw-border-opacity:1;color:${col}`; const c = parse(w.getComputedStyle(probe).color); return c.length > 3 && c[3] < .9 ? null : c.slice(0, 3); };
    try {
      for (const mode of ['light', 'dark']) for (const accent of ACCENTS) {
        root.dataset.theme = mode; root.dataset.accent = accent; const where = mode + '/' + accent;
        for (const bg of ['bg', 'surface', 'sidebar']) { need('text', bg, where); need('muted', bg, where); }
        need('muted', 'surface-2', where); need('text', 'key', where); need('ink', 'accent', where); need('ink', 'accent-2', where);
        need('accent-text', 'bg', where); need('accent-text', 'surface', where);
        for (const st of ['good', 'bad', 'amber']) for (const bg of ['bg', 'surface']) need(st, bg, where);
        // Labels on their own tints (badges, notices, quiz answers): up to 20% of the colour over a page or card.
        for (const a of [.1, .15, .2]) for (const bg of ['bg', 'surface']) {
          for (const st of ['good', 'bad', 'amber']) { const r = ratio(tok(st), tintOf(st, bg, a)); if (!(r >= 4.5)) throw new Error(`${st} on its ${a * 100}% tint over ${bg} is ${r.toFixed(2)}:1 in ${where}`); }
          const r = ratio(tok('accent-text'), tintOf('accent', bg, a)); if (!(r >= 4.5)) throw new Error(`accent text on a ${a * 100}% accent tint over ${bg} is ${r.toFixed(2)}:1 in ${where}`);
        }
        for (const [sel, col] of focusRules) { const c = paint(col); if (!c) continue; for (const bg of ['bg', 'surface']) { const r = ratio(c, tok(bg)); if (!(r >= 3)) throw new Error(`focus style ${sel} is ${r.toFixed(2)}:1 on ${bg} in ${where}`); } }
        for (const k of HLJS) { const r = ratio(parse(w.getComputedStyle(code.querySelector('.hljs-' + k)).color).slice(0, 3), tok('well')); if (!(r >= 4.5)) throw new Error(`code colour ${k} is ${r.toFixed(2)}:1 in ${mode}`); }
      }
      // Every accent has its own colours (one with no rule would quietly fall back to blue and pass the checks above).
      for (const mode of ['light', 'dark']) {
        root.dataset.theme = mode;
        const fills = ACCENTS.map(a => { root.dataset.accent = a; return tok('accent').join(); });
        if (new Set(fills).size !== ACCENTS.length) throw new Error(`${mode}: some accents share a colour: ` + fills.join(' | '));
      }
      // Code in a Mixed page is on the light background: its colours must read there too.
      root.dataset.theme = 'mixed';
      for (const k of HLJS) { const r = ratio(parse(w.getComputedStyle(code.querySelector('.hljs-' + k)).color).slice(0, 3), tok('well')); if (!(r >= 4.5)) throw new Error(`code colour ${k} is ${r.toFixed(2)}:1 in mixed`); }
      // Mixed is the two checked sets put together: the page takes light's, the frame takes dark's.
      const side = doc().querySelector('[data-shell=sidebar]'), cssVar = (e, n) => w.getComputedStyle(e).getPropertyValue('--' + n).trim();
      const KEYS = ['bg', 'surface', 'sidebar', 'bar', 'key', 'text', 'muted', 'border', 'accent', 'accent-2', 'ink', 'accent-text'];
      for (const accent of ACCENTS) {
        root.dataset.accent = accent;
        root.dataset.theme = 'light'; const light = KEYS.map(k => cssVar(root, k));
        root.dataset.theme = 'dark'; const dark = KEYS.map(k => cssVar(root, k));
        root.dataset.theme = 'mixed';
        KEYS.forEach((k, i) => {
          if (cssVar(root, k) !== light[i]) throw new Error(`mixed/${accent}: the page's --${k} is ${cssVar(root, k)}, not light's ${light[i]}`);
          if (cssVar(side, k) !== dark[i]) throw new Error(`mixed/${accent}: the frame's --${k} is ${cssVar(side, k)}, not dark's ${dark[i]}`);
        });
        if (w.getComputedStyle(side).color !== 'rgb(' + dark[KEYS.indexOf('text')].split(/\s+/).join(', ') + ')') throw new Error(`mixed/${accent}: the frame's text colour is ${w.getComputedStyle(side).color}`);
        if (w.getComputedStyle(side).colorScheme !== 'dark') throw new Error('the frame is not dark for the browser (scrollbars, menus)');
      }
    } finally { probe.remove(); code.remove(); root.dataset.theme = keep[0]; if (keep[1]) root.dataset.accent = keep[1]; else delete root.dataset.accent; }
  });
  await step('menu shows names', async () => {
    const nav = doc().querySelector('[role=navigation][aria-label=Main]');
    for (const s of ['Learn', 'Home', 'Current plan', 'Review', 'Study tools', 'Notes', 'Insights', 'Weak spots', 'Community', 'Forum']) if (!nav.innerText.toLowerCase().includes(s.toLowerCase())) throw new Error('missing ' + s);
    if (text().includes(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))) throw new Error('date still shown');
    const here = doc().querySelector('header nav[aria-label="You are here"]');
    if (!here || here.innerText.trim() !== 'Dashboard') throw new Error('top bar does not say Dashboard: ' + (here && here.innerText));
  });
  await step('menus give focus back and close when focus leaves', async () => {
    const help = () => [...doc().querySelectorAll('[data-shell=sidebar] button')].find(b => /^Help/.test(b.getAttribute('aria-label') || ''));
    const menu = () => [...doc().querySelectorAll('[role=menu]')].find(m => m.textContent.includes('Request a feature'));
    // The Help menu holds the keyboard while it is open; a press outside closes it and leaves the page usable.
    await click('Help'); await until('the Help menu', menu); await modal(menu());
    press(doc().documentElement); await gone('Request a feature'); await until('the page is free again', () => !frozen());
    await click('Help'); await click('Questions and answers'); await on(/^\/forum\//);
    await until('focus back on Help', () => doc().activeElement === help());
    await visit('/');
  });
  await step('help menu opens and closes', async () => {
    await click('Help');
    for (const s of ['Share a plan', 'Request a feature', 'Questions and answers']) await see(s);
    doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await gone('Request a feature');
  });
  await step('collapsed menu keeps names and survives reload', async () => {
    await click('Show or hide the menu'); await visit('/');
    const a = doc().querySelector('[role=navigation][aria-label=Main] a[aria-label^=Notes]');
    if (!a || a.getBoundingClientRect().width > 40) throw new Error('not collapsed or no name');
    await click('Show or hide the menu'); await until('names again', () => doc().querySelector('[role=navigation][aria-label=Main]')?.innerText.includes('Notes'));
  });
  await step('transcript needs progress',async () => { try { await click('Account menu'); await click('Settings'); await settingsTab('Account & Privacy'); await see('An official verifiable record'); await click('Issue new transcript'); await see('Finish a lesson or take a quiz first'); } finally { await visit('/'); } });
  await step('create plan', async () => { await fill('#topic', 'Testing'); await click('Set up course'); await wizardTo('How much do you know'); await finishWizard(); await see('Building your learning plan'); await until('plan page', () => btn('Invite someone')); await on(/^\/plans\/plan-[^/]+$/); if (!doc().title.includes('Learning with AI')) throw new Error('title'); });
  await step('dashboard says what to do next', async () => {
    const plan = at();
    try {
      await click('Home'); await see('Start here'); await see('Start a streak today');
      const hr = new F.contentWindow.Date().getHours(), part = hr >= 5 && hr < 12 ? 'morning' : hr >= 12 && hr < 18 ? 'afternoon' : 'evening';
      const h1 = doc().querySelector('main h1'); if (!h1 || h1.innerText.trim() !== `Good ${part}, Tester`) throw new Error('greeting: ' + (h1 && h1.innerText));
      if (doc().querySelector('[data-map-label]')) throw new Error('map still on the dashboard');
      if (/\b0\s*days in a row/.test(text())) throw new Error('big zero streak');
    } finally { await visit(plan); } // the next step clicks Start on the plan page
  });
  await step('learners see no talk of costs', async () => {
    const back = at(), money = /\b(cents?|costs?)\b/i;
    try {
      await click('Plan settings'); await see('Check new lessons against the web'); if (money.test(text())) throw new Error('Plan settings mention costs');
      doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await visit('/start?topic=Gardening'); await wizardTo('Check lessons against the web'); // (the wizard shows the topic: a neutral one) if (money.test(text())) throw new Error('course setup mentions costs');
    } finally { await visit(back); }
  });
  await step('start lesson', async () => { await click('Start'); await see('hello'); await see('Finish and take the quiz'); await on(/\/lessons\/les-/); });
  await step('lesson shows its sources', async () => { await see('hello researched'); await see('Checked '); const links = [...doc().querySelectorAll('section[aria-label=Sources] a')]; if (links.length !== 6 || !links.every(a => a.href.startsWith('https://example.com/') && a.rel.includes('noopener'))) throw new Error('links ' + links.length); const cites = [...doc().querySelectorAll('article a[aria-label^="Source "]')].map(a => a.textContent).join(); if (cites !== '1') throw new Error('cites ' + cites); });
  await step('lesson reads cleanly', async () => {
    const bar = doc().querySelector('[aria-label="Lesson navigation"]');
    if (!bar || !/Lesson 1 of \d/.test(bar.innerText)) throw new Error('no lesson bar');
    const h1 = doc().querySelector('article h1'); if (!h1.parentElement.innerText.includes('Key concepts')) throw new Error('concepts not under title');
    // The finish button stays on screen however tall or narrow the window is.
    for (const [w, h] of [[1720, 1300], [1720, 700], [1100, 700]]) { F.style.width = w + 'px'; F.style.height = h + 'px'; await sleep(250); sticks(); fits(); const f = [...bar.querySelectorAll('button')].filter(b => b.getClientRects().length).pop(); if (!f || f.getBoundingClientRect().bottom > h) throw new Error('finish hidden at ' + w + 'x' + h); }
    F.style.width = ''; F.style.height = ''; await sleep(250);
    await click('Lessons'); const dlg = await until('drawer', () => dialog('Lessons in this module'));
    await modal(dlg);
    doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await until('drawer closed', () => !dialog('Lessons in this module'));
    if (!doc().activeElement.textContent.trim().startsWith('Lessons')) throw new Error('focus not back on Lessons: ' + doc().activeElement.tagName);
    // Leaving through the drawer (the course name at its top) must not leave the app frozen.
    const lessonAt = at(); await click('Lessons'); const dl = await until('drawer again', () => dialog('Lessons in this module'));
    [...dl.querySelectorAll('button')].find(b => b.textContent.trim() === 'T').click(); await on(/^\/plans\/plan-[^/]+$/);
    await sleep(200); if (frozen()) throw new Error('the app is frozen after leaving through the drawer');
    await visit(lessonAt);
    await click('Export'); await see('Markdown');
    doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  await step('check again keeps the old version', async () => { F.contentWindow.confirm = noConfirm; await click('Check again'); await answer('Rewrite lesson'); await see('Updating'); await until('switch', () => btn('Switch to the other version')); await see('hello researched'); await click('Switch to the other version'); await see('hello researched'); });
  await step('refresh stays on the lesson', async () => { const p = at(); await visit(p); await see('hello'); if (at() !== p) throw new Error(at()); });
  await step('browser back and forward', async () => { const p = at(); await click('Notes'); await on(/^\/notes$/); F.contentWindow.history.back(); await see('hello'); await sleep(400); F.contentWindow.history.forward(); await until('forward, at ' + at(), () => at() === '/notes'); await see('private Markdown notebook'); await sleep(400); F.contentWindow.history.back(); await see('hello'); if (at() !== p) throw new Error(at()); });
  await step('tutor knows the lesson', async () => { await click('Ask the tutor'); await see('Ask about this lesson'); await click('Explain this more simply'); await until('lesson answer', () => [...doc().querySelectorAll('strong')].some(x => x.textContent === 'the lesson')); await until('ready', ask); await click('Expand chat'); await on(/^\/tutor$/); await see('the lesson'); await fill(ask, 'again'); await until('can send', () => btn('Send message')); ask().form.requestSubmit(); await until('still knows', () => [...doc().querySelectorAll('strong')].filter(x => x.textContent === 'the lesson').length === 2); await click('Back'); await see('Finish and take the quiz'); });
  await step('knowledge check', async () => {
    // Written in place: the lesson stays on screen (no full-page wait), and after the course reloads the page is
    // still at the knowledge check, not back at the top.
    const pageEl = () => doc().querySelector('article')?.closest('.page');
    F.style.height = '560px'; await sleep(300); // a short window, so the knowledge check is below the fold
    try {
    const gen = await until('Generate Knowledge Check', () => btn('Generate Knowledge Check'));
    gen.scrollIntoView({ block: 'center' }); await sleep(300);
    const before = pageEl().scrollTop; if (before < 50) throw new Error('the test could not scroll down to the knowledge check');
    let left = false; const watch = setInterval(() => { if (!doc().querySelector('article h1')) left = true; }, 40);
    const entry = () => F.contentWindow.history.state?.idx; // the router's place in history (history.length stops at 50)
    const entries = entry(); if (typeof entries !== 'number') throw new Error('no history position to compare');
    gen.focus(); gen.click();
    await until('exercise', () => btn('Check answer') || text().includes('Check answer')); await sleep(900); clearInterval(watch);
    if (left) throw new Error('the lesson left the screen while its knowledge check was written');
    await soft('focus', async () => { const ae = doc().activeElement; if (!ae || ae === doc().body || !ae.textContent.includes('Knowledge Check')) throw new Error('keyboard focus was lost after Generate Knowledge Check: ' + (ae && ae.tagName)); });
    if (entry() !== entries) throw new Error('writing the knowledge check added a history entry for the same page (Back seems to do nothing)');
    const after = pageEl().scrollTop; if (after < before - 200) throw new Error(`the page jumped from ${Math.round(before)} to ${Math.round(after)}`);
    const kc = [...doc().querySelectorAll('article h3')].find(h => h.textContent.includes('Knowledge Check'));
    const kr = kc?.getBoundingClientRect(); if (!kr || kr.top > F.clientHeight || kr.bottom < -400) throw new Error('the knowledge check is not in view'); const o = await until('option', () => [...doc().querySelectorAll('article button')].find(b => b.textContent.trim() === 'a')); o.click(); await sleep(100); await click('Check answer'); await see('ok');  } finally { F.style.height = ''; await sleep(300); }
  flush();
  });
  await step('finish lesson opens quiz', async () => { await finishLesson(() => click('Finish and take the quiz')); await see('Question 1 of 1'); await on(/\/modules\/mod-.*\/quiz$/); });
  await step('quiz passes', async () => { const o = await until('answer', () => [...doc().querySelectorAll('main button')].find(b => /^[A-D]a$/.test(b.textContent.trim())));
    // On a phone the progress sits above the question, where it can be seen; the side panel is for wide screens.
    const row = () => doc().querySelector('main [aria-label="Your answers"]'), shows = e => Boolean(e && e.getClientRects().length);
    F.style.width = '390px'; await sleep(300);
    try {
      if (!shows(row())) throw new Error('no progress row on a phone');
      if (row().getBoundingClientRect().top > doc().querySelector('main h2').getBoundingClientRect().top) throw new Error('the progress row is below the question');
      if ([...doc().querySelectorAll('main aside')].some(shows)) throw new Error('the side panel still shows on a phone');
      fits(); o.click(); await sleep(100);
      if (row().querySelector('li').textContent.trim() !== 'Question 1, answered' || !/1 of 1 answered/.test(row().parentElement.textContent)) throw new Error('the row does not show the answer: ' + row().parentElement.textContent);
    } finally { F.style.width = ''; await sleep(300); }
    if (shows(row())) throw new Error('the phone row shows on a wide screen'); await click('Finish quiz'); await see('You passed'); await on(/\/results$/); });
  await step('results after refresh go to the plan', async () => { await visit(at()); await on(/^\/plans\/plan-[^/]+$/); await until('passed', () => text().includes('1 of 1')); });
  await step('continue to plan', async () => {
    await until('100%', () => btn('Invite someone') && text().includes('1 of 1'));
    await until('crumb', () => doc().querySelector('header nav[aria-label="You are here"]')?.innerText.trim() === 'T');
    if (!doc().querySelector('main [role=progressbar]')) throw new Error('no progress bar');
    if (text().includes('Check new lessons against the web')) throw new Error('settings not tucked away');
    await click('Plan settings'); await see('Check new lessons against the web'); await see('Write one step ahead');
    doc().querySelector('[role=tab]').focus(); await gone('Write one step ahead'); // focus moved away: the menu closed
    await click('Plan settings'); await see('Write one step ahead');
    doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await gone('Write one step ahead');
    await until('focus back on Plan settings', () => doc().activeElement?.textContent.includes('Plan settings'));
    await click('Map'); await until('map', () => doc().querySelector('[data-map-label]'));
    const m = doc().querySelector('[aria-label^="Module 1"]').closest('.card').getBoundingClientRect().height; if (m > 900) throw new Error('map too tall ' + m);
    await click('Outline');
  });
  await step('Mac window layout', async () => {
    const side = () => doc().querySelector('[data-shell=sidebar]').getBoundingClientRect(), bar = () => doc().querySelector('[data-shell=bar]').getBoundingClientRect();
    const check = () => { const s = side(), b = bar();
      if (s.left !== 0 || s.top !== 0 || Math.round(s.height) !== F.clientHeight) throw new Error('sidebar not flush: ' + JSON.stringify(s));
      if (Math.abs(b.left - s.right) > 1 || Math.abs(b.right - F.clientWidth) > 1 || b.top !== 0) throw new Error('top bar does not span the content column'); };
    const root = doc().documentElement, keep = root.dataset.theme;
    // Progress is drawn in the accent, as on a Mac.
    const fillBar = doc().querySelector('main [role=progressbar] > div'), acc = 'rgb(' + F.contentWindow.getComputedStyle(root).getPropertyValue('--accent').trim().split(/\s+/).join(', ') + ')';
    if (!fillBar || F.contentWindow.getComputedStyle(fillBar).backgroundColor !== acc) throw new Error('progress is not in the accent color');
    try { check(); F.style.width = '2200px'; await sleep(300); check();
      const back = at();
      try {
        await visit('/settings/transcript'); const head = doc().querySelector('main header').getBoundingClientRect(), panel = doc().querySelector('main .card').getBoundingClientRect();
        if (Math.abs(head.left - panel.left) > 1) throw new Error(`transcript panel (${Math.round(panel.left)}) is not aligned with its header (${Math.round(head.left)})`);
        await visit('/tutor'); const chat = doc().querySelector('.page-fixed > *').getBoundingClientRect(); if (chat.width > 1401) throw new Error('tutor chat is ' + Math.round(chat.width) + 'px wide');
      } finally { await visit(back); }
      for (const m of ['light', 'dark']) { root.dataset.theme = m; await sleep(400); shows('[role=tab][aria-selected=true]'); } // let colour transitions finish
    } finally { F.style.width = ''; root.dataset.theme = keep; await sleep(200); }
  });
  // On a phone, a menu's panel must not run off the edge of the screen (the page hides what sticks out).
  const panelFits = async label => {
    const b = await until('menu ' + label, () => [...doc().querySelectorAll('button[aria-haspopup]')].find(x => x.getClientRects().length && x.textContent.includes(label)));
    press(b); const p = await until('panel ' + label, () => doc().getElementById(b.getAttribute('aria-controls'))); await sleep(100);
    const r = p.getBoundingClientRect(); doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    if (r.left < 0 || r.right > F.clientWidth) throw new Error(`${label} menu cut off: ${Math.round(r.left)}..${Math.round(r.right)} of ${F.clientWidth}`);
  };
  await step('menus stay on screen on a phone', async () => {
    const back = at(); F.style.width = '390px'; await sleep(300);
    // fits(): nothing spills out of a card on a phone either.
    try { await panelFits('Plan settings'); await visit('/'); fits(); await panelFits('in a row');
      await visit('/settings'); await click('Change appearance'); const sheet = { width: (await until('sheet', () => dialog('Appearance'))).offsetWidth }; // (its width without the opening animation's scale)
      doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const vw = doc().documentElement.clientWidth; if (Math.abs(sheet.width - (vw - 24)) > 1) throw new Error('phone pop-up is ' + Math.round(sheet.width) + 'px of ' + vw + ', not 12px from each side');
    } finally { F.style.width = ''; await sleep(200); await visit(back); }
  });
  let tr = '', planPath = '';
  const api = async (m, p, b) => { const r = await fetch('/api' + p, { method: m, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) }); return r.status === 204 ? null : r.json(); };
  await step('transcript shows names literally', async () => { planPath = at(); const me = await api('GET', '/auth/me'); await api('PUT', '/users/' + (me.user || me).id, { name: '<b>Tester</b>' }); });
  await step('transcript issue', async () => { try { await visit('/settings'); await settingsTab('Account & Privacy'); await click('Issue new transcript'); await until('course listed', () => doc().querySelector('main [role=checkbox]')); if (!doc().querySelector('main [role=checkbox][aria-checked=true]')) throw new Error('course not ticked'); await click('Issue'); await see('Official Academic Transcript'); await see('100%'); await see('TR-'); await see('<b>Tester</b>'); if (doc().querySelector('.transcript b')) throw new Error('name became markup'); await on(/^\/transcripts\/[\w-]{12}$/); tr = at(); await see('Withdraw'); } finally { await api('PUT', '/users/' + (await api('GET', '/auth/me')).id, { name: 'Tester' }); } });
  await step('back to the plan', async () => { await visit(planPath); await until('plan', () => btn('Invite someone')); });
  await step('documents keep their print text size', async () => {
    const back = at(); await visit(back + '/book');
    const e = await until('book text', () => doc().querySelector('.paper .text-sm')); const px = F.contentWindow.getComputedStyle(e).fontSize;
    const h = doc().querySelector('.paper h1, .paper h2'); if (!/Geist/.test(F.contentWindow.getComputedStyle(h).fontFamily)) { await visit(back); throw new Error('document headings lost Geist: ' + F.contentWindow.getComputedStyle(h).fontFamily); }
    await visit(back); if (px !== '14px') throw new Error('course book small text is ' + px + ', was 14px');
  });
  await step('print styles applied', async () => { const href = doc().querySelector('link[rel=stylesheet]').href; const css = await (await fetch(href)).text(); const print = (css.match(/@media print\{.*/s) || [''])[0]; if (!print.includes('.transcript') || !/break-inside:avoid/.test(print) || !print.includes('table-header-group')) throw new Error('print rules missing'); });
  await step('practice quiz reuses questions', async () => { [...doc().querySelectorAll('main li button[aria-expanded="false"]')][0]?.click(); await sleep(150); await click('Practice quiz'); await see('Question 1 of 1'); await click('Back'); await until('plan', () => btn('Invite someone')); });
  await step('review: a question comes back', async () => { await visit('/review'); await see('question'); await until('due', () => { if (text().includes('Nothing due right now')) F.contentWindow.location.reload(); return [...doc().querySelectorAll('main button')].some(b => /^\d[a-d]$/.test(b.textContent.trim())); }); });
  await step('review: wrong answer returns, right answer finishes', async () => { const pick = async l => { const b = await until('option ' + l, () => [...doc().querySelectorAll('main button')].find(b => b.textContent.trim().endsWith(l) && /^\d[a-d]$/.test(b.textContent.trim()))); return b; }; (await pick('b')).click(); await see('Not quite'); await click('Next'); await until('marked as a retry', () => [...doc().querySelectorAll('main span')].some(x => x.textContent.trim() === 'Retry')); const b = await pick('a'); doc().body.dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: b.textContent.trim()[0], bubbles: true })); await see('Correct'); if (doc().activeElement.textContent.trim() !== 'Finish session') throw new Error('focus ' + doc().activeElement.textContent); await click('Finish session'); await see('You cleared 1 item (0 right on the first try)'); [...doc().querySelectorAll('main button')].find(b => b.textContent.trim() === 'Dashboard').click(); await see('Dashboard'); await until('review strip', () => /ready to review|up to date on review/.test(text())); });
  await step('review: badge in the menu', async () => { await until('badge', () => { if (!btn('Review, 1 ready')) F.contentDocument.dispatchEvent(new F.contentWindow.Event('visibilitychange')); return btn('Review, 1 ready'); }); await click('Review, 1 ready'); await see('0 / 1 cleared'); await click('Back'); });
  await step('unknown addresses are handled', async () => { await visit('/plans/nope'); await see('Plan not found'); await visit('/nonsense/page'); await see('Page not found'); await visit('/forum/nope'); await see('Post not found'); await visit('/admin'); await see('Dashboard'); await visit('/setup'); await see('Dashboard'); await visit('/new/99'); await see('Dashboard'); });
  await step('dashboard at the end of a module points to its quiz', async () => {
    const r = await (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Quinn', email: 'q' + Date.now() + '@example.invalid', password: 'longenough1' }) })).json();
    const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.token };
    const L = t => ({ title: t, concepts: ['c'], contentParts: [{ type: 'explanation', header: 'h', content: 'x' }] });
    const imp = plans => fetch(`/api/users/${r.user.id}/import`, { method: 'POST', headers: H, body: JSON.stringify({ plans }) }); // replaces the account's plans
    const empty = { topic: 'e', title: 'Empty Start', autoWrite: false, modules: [{ title: 'Nothing yet', description: 'd' }] };
    const chart = () => doc().querySelector('[aria-label="Best quiz scores"]');
    const scored = { topic: 's', title: 'Scored Plan', autoWrite: false, modules: ['One', 'Two', 'Three'].map(t => ({ title: t, quizPassed: true, quizScore: 80, lessons: [{ ...L(t + ' lesson'), completed: true }] })) };
    await imp([empty]);
    actAs(r.token);
    try {
      // A course whose first module has no lessons yet: the card says to write them.
      await visit('/'); await see('Write the lessons');
      // The dashboard has no Up next list and no Further reading card, and no quiz chart before three quizzes are passed.
      if (doc().querySelector('section[aria-label="Up next"]') || /Further reading|Find articles/.test(text())) throw new Error('Up next or Further reading is still on the dashboard');
      if (chart()) throw new Error('quiz chart shown with no passed quizzes');
      // Topic of the day is gone: no card, and no route behind it.
      if (/Topic of the day/i.test(text())) throw new Error('Topic of the day is still on the dashboard');
      if ((await fetch('/api/topic-of-the-day', { headers: H })).status !== 404) throw new Error('the topic of the day route still answers');
      // Three passed quizzes: the chart sits under the continue card, not down in Discover.
      await imp([scored]);
      await visit('/'); await until('quiz chart', chart);
      const cont = doc().querySelector('section[aria-label="Current plan"]');
      if (!cont || chart().parentElement !== cont.parentElement) throw new Error('the quiz chart is not under the continue card');
      if (chart().closest('section[aria-label="Discover"]')) throw new Error('the quiz chart is still in Discover');
      const prefs = { level: 'new', minutes: 10, depth: 'standard', goal: '' };
      await imp([empty, { topic: 'q', title: 'Quiz Plan', autoWrite: false, preferences: prefs, modules: [{ title: 'First', lessons: [L('A'), L('B')] }, { title: 'Second', lessons: [L('C')] }] }]);
      const p = (await (await fetch(`/api/users/${r.user.id}/plans`, { headers: H })).json()).find(x => x.title === 'Quiz Plan');
      // The continue card opens the first lesson.
      await visit('/'); await click('Start first lesson'); await on(/\/lessons\//);
      // Locks say how to open them: the second lesson, the second module, and its map stop.
      await visit('/plans/' + p.id); await see('Opens after the lesson before'); await see("Opens when you pass Module 1's quiz");
      F.style.width = '360px'; await sleep(300);
      const narrow = [...doc().querySelectorAll('main li button:disabled')].map(b => b.querySelector('span.min-w-0')).filter(Boolean).map(t => t.getBoundingClientRect().width); // locked rows
      F.style.width = ''; await sleep(300);
      if (!narrow.length || Math.min(...narrow) < 120) throw new Error('locked lesson titles squeezed on a phone: ' + narrow.map(Math.round).join(', ') + 'px');
      const [tOut, tMap] = doc().querySelectorAll('[role=tablist] [role=tab]');
      // One tab stop for the pair: the list itself, which hands focus on to the chosen tab.
      const list = tOut.parentElement, stops = [list, tOut, tMap].map(e => e.tabIndex);
      if (stops.join() !== '0,-1,-1') throw new Error('the tabs are not a single tab stop: ' + stops.join(' '));
      list.focus(); await until('focus on the chosen tab', () => doc().activeElement === tOut);
      if (tOut.tabIndex !== 0 || tMap.tabIndex !== -1) throw new Error('not one tab stop once focused: ' + tOut.tabIndex + ' ' + tMap.tabIndex);
      tOut.focus(); tOut.dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await until('Map chosen by keyboard', () => doc().querySelector('[role=tab][aria-selected=true]')?.textContent.includes('Map') && doc().activeElement?.textContent.includes('Map'));
      await click('Outline'); await click('Map'); const stop = await until('stop', () => doc().querySelector('[aria-label^="Module 2"]'));
      if (!/Opens when you pass Module 1's quiz/.test(stop.title + ' ' + stop.getAttribute('aria-label'))) throw new Error('locked map stop does not say how to open it');
      doc().querySelector('[aria-label^="Module 1"]').click(); await until('outline', () => doc().querySelector('[role=tab][aria-selected=true]')?.textContent.includes('Outline'));
      await until('focus on the chosen module', () => doc().activeElement?.closest('li')?.textContent.includes('First'));
      await click('Outline');
      for (const l of p.modules[0].lessons) await fetch(`/api/plans/${p.id}/lessons/${l.id}/complete`, { method: 'POST', headers: H });
      await visit('/');
      const card = await until('card', () => [...doc().querySelectorAll('section[aria-label="Current plan"]')].find(x => x.innerText.includes('Go to the quiz')));
      const t = card.innerText.replace(/\s+/g, ' ');
      if (/Lesson \d+ of \d+/.test(t) || !t.includes('Module 1 · Quiz')) throw new Error('card mixes up the quiz and the next module: ' + t);
      // A finished lesson still opens, and the last lesson's bar offers the quiz.
      await visit(`/plans/${p.id}/lessons/${p.modules[0].lessons[1].id}`); await until('the bar offers the quiz', () => btn('Take the quiz'));
      // The quiz is not written yet: the card's "Go to the quiz" writes it first, then opens it.
      const goTo = () => [...doc().querySelectorAll('section[aria-label="Current plan"] button')].find(b => b.textContent.includes('Go to the quiz'));
      await visit('/'); (await until('Go to the quiz', goTo)).click(); await see('Building your quiz');
      for (let i = 0; i < 60 && !/\/quiz$/.test(at()); i++) await sleep(250); // the app opens the quiz once it is written
      if (!/\/quiz$/.test(at())) throw new Error('the quiz did not open once written: ' + at());
      // Once written: the card's "Go to the quiz" opens the quiz itself, and the trail names it.
      await visit('/'); (await until('Go to the quiz', goTo)).click(); await on(/\/quiz$/);
      const trail = () => doc().querySelector('header nav[aria-label="You are here"]');
      await until('the trail names the quiz', () => trail() && /Quiz: First/.test(trail().innerText));
      await imp([{ topic: 'o', title: 'Odd State', autoWrite: false, modules: [{ title: 'Passed One', quizPassed: true, quizScore: 80, lessons: [{ ...L('P1'), completed: true }, L('P2')] }, { title: 'Next Module', description: 'not written yet' }] }]);
      await visit('/'); const odd = await until('card', () => doc().querySelector('section[aria-label="Current plan"]'));
      await until('card says Write the lessons', () => odd.innerText.includes('Write the lessons'));
      if (!odd.innerText.includes('Next Module') || odd.innerText.includes('P2')) throw new Error('the card names a different step than its button: ' + odd.innerText.replace(/\s+/g, ' ').slice(0, 160));
    } finally { noAct(); await visit('/'); }
  });
  await step('home shows finished plan', async () => { await click('Home'); await see('Dashboard'); await see('Finished'); });
  // The setup wizard: topic (step 1), level, language and goal (step 2), depth and lesson length (step 3), then create.
  await step('setup answers shape the course', async () => {
    const choose = async x => { (await until('choice ' + x, () => [...doc().querySelectorAll('label')].find(l => l.textContent.startsWith(x)))).click(); await sleep(60); };
    await fill('#topic', 'Chess'); await click('Set up course'); await until('the topic carried over', () => doc().querySelector('#plan-topic')?.value === 'Chess');
    await wizardTo('How much do you know'); await choose('Experienced'); await fill('#plan-goal', 'win games');
    await wizardTo('How far do you want to go'); await choose('In depth'); await choose('40 minutes');
    await finishWizard(); await until('plan page', () => btn('Invite someone'));
    await until('chips', () => text().includes('40 minute lessons') && text().includes('Goal: win games') && text().includes('Experienced'));
    await visit('/start'); await until('an empty topic', () => doc().querySelector('#plan-topic')?.value === '');
    await visit('/start?topic=Go%20%26%20Rust%3F'); await until('odd topic', () => doc().querySelector('#plan-topic')?.value === 'Go & Rust?');
    await wizardTo('How much do you know'); await until('remembered', () => [...doc().querySelectorAll('input[name=level]')][2].checked);
    await click('Home'); await see('Dashboard');
  });
  await step('refresh while building keeps going, billed once', async () => { await fill('#topic', 'Refreshed'); await click('Set up course'); await wizardTo('How much do you know'); const n = Number(await (await fetch('/count')).text()); await finishWizard(); await see('Building your learning plan'); const p = at(); await visit(p); await until('plan page', () => /^\/plans\/plan-/.test(at()) && btn('Invite someone')); const m = Number(await (await fetch('/count')).text()); if (m - n !== 2) throw new Error('AI calls: ' + (m - n)); });
  await step('refresh while writing a lesson, double click billed once', async () => { const n = Number(await (await fetch('/count')).text()); const b = await until('start', () => btn('Start')); b.click(); b.click(); await see('Preparing'); await visit(at()); await see('hello'); await sleep(1500); await until('quiz ready', () => !btn('Building your quiz')); const m = Number(await (await fetch('/count')).text()); if (m - n !== 6 /* research, video search, lesson, review, quiz, quick review */) throw new Error('AI calls: ' + (m - n)); await click('Home'); await see('Dashboard'); });
  await step('leaving shows it is still working', async () => { await fill('#topic', 'Chip'); await click('Set up course'); await finishWizard(); await see('Building your learning plan'); await click('Notes'); await until('chip', () => btn('Building your learning plan')); await click('Building your learning plan'); await until('plan page', () => /^\/plans\/plan-/.test(at()) && btn('Invite someone')); await click('Home'); });
  await step('sources can be turned off', async () => { await fill('#topic', 'Plain'); await click('Set up course'); await wizardTo('Check lessons against the web'); press(doc().querySelector('#plan-sources')); await sleep(80); await finishWizard(); await until('plan page', () => /^\/plans\/plan-/.test(at()) && btn('Invite someone')); await click('Plan settings'); const sw = await until('switch', () => doc().querySelector('[role=switch]')); if (sw.getAttribute('aria-checked') !== 'false') throw new Error('still on'); doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); const n = Number(await (await fetch('/count')).text()); await click('Start'); await see('Details may be out of date'); if (text().includes('hello researched')) throw new Error('researched'); await sleep(1500); await until('quiz ready', () => !btn('Building your quiz')); const m = Number(await (await fetch('/count')).text()); if (m - n !== 5 /* video search, lesson, review, quiz, quick review */) throw new Error('AI calls ' + (m - n)); await click('Check against the web'); await answer('Rewrite lesson'); await see('hello researched'); await click('Switch to the other version'); await see('Details may be out of date'); await click('Home'); await see('Dashboard'); });
  await step('only the first lesson has a wait screen', async () => {
    await fill('#topic', 'CHAINTOPIC'); await click('Set up course'); await wizardTo('Check lessons against the web'); await finishWizard(); await until('plan page', () => /^\/plans\/plan-/.test(at()) && btn('Lesson One')); await click('Lesson One'); await see('You can leave this page'); await see('hello');
    let waits = 0; const labels = new Set(); const look = new F.contentWindow.MutationObserver(() => { const b = fin(); if (b) labels.add(b.textContent); if (/You can leave this page/.test(doc().body.innerText)) waits++; }); look.observe(doc().body, { childList: true, subtree: true, characterData: true });
    const fin = () => [...doc().querySelectorAll('[aria-label="Lesson navigation"] button')].find(b => /^(Finding sources|Writing the|Saving|Finish and)/.test(b.textContent));
    const title = async s => until('lesson ' + s, () => doc().querySelector('article h1')?.textContent === s);
    const lesson = async (name, waitText) => { await title(name); await see('hello'); await until('waits: ' + waitText, () => fin().disabled && waitText.test(fin().textContent)); const p = at(); fin().click(); await sleep(150); if (at() !== p) throw new Error('moved while waiting'); await until('button back', () => !fin().disabled); await finishLesson(() => fin().click()); };
    for (const mod of ['A', 'B']) {
      await lesson('Lesson One', /^(Finding sources|Writing the lesson|Checking it|Saving it)…$/); await lesson('Lesson Two', /^(Finding sources|Writing the lesson|Checking it|Saving it)…$/); await lesson('Lesson Three', /^(Writing the questions|Saving them)…$/);
      await see('Question 1 of 1'); const o = await until('answer', () => [...doc().querySelectorAll('main button')].find(b => /^[A-D]a$/.test(b.textContent.trim()))); o.click(); await sleep(100); await click('Finish quiz'); await see('You passed');
      if (mod === 'A') { const c = () => [...doc().querySelectorAll('main button')].find(b => /^(Continue|Planning|Finding|Writing|Saving)/.test(b.textContent)); await until('module ready', () => !c().disabled && c().textContent === 'Continue'); c().click(); }
    }
    look.disconnect(); if (waits) throw new Error('wait screens: ' + waits); for (const l of ['Finding sources…', 'Writing the lesson…']) if (!labels.has(l)) throw new Error('never showed ' + l + ': ' + [...labels]); await click('Continue'); await until('finished', () => text().includes('2 of 2')); });
  await step('going back to written lessons creates nothing', async () => { const n = Number(await (await fetch('/count')).text()); let seen = 0; for (const name of ['Lesson One', 'Lesson Two', 'Lesson Three']) { if (!btn(name)) await click('CHAINMOD A'); await click(name); await until('open ' + name, () => doc().querySelector('article h1')?.textContent === name); await see('hello'); if (/You can leave this page/.test(text())) throw new Error('wait screen'); await sleep(1600); seen++; F.contentWindow.history.back(); await until('back on plan', () => /^\/plans\/[^/]+$/.test(at())); await sleep(200); } const m = Number(await (await fetch('/count')).text()); if (seen !== 3 || m !== n) throw new Error('AI calls: ' + (m - n)); await click('Home'); await see('Dashboard'); });
  await step('practice: the dashboard fits', async () => { await fill('#topic', 'Reading'); await click('Set up course'); await wizardTo('How much do you know'); await finishWizard(); await until('plan page', () => btn('Invite someone')); await click('Home'); await see('Your plans'); fits(); for (const w of [2200, 1300, 800, 390]) { F.style.width = w + 'px'; await sleep(250); fits(); } F.style.width = ''; await sleep(250); });
  if (location.search.includes('stop')) { out.push('DONE'); document.getElementById('r').textContent = out.join('\n'); doc().querySelector('main .page')?.scrollTo(0, 9999); await sleep(400); return; }
  await step('AI failure is shown and recoverable', async () => { await fill('#topic', 'RATELIMIT'); await click('Set up course'); await wizardTo('How much do you know'); await finishWizard(); await see('AI service is busy'); await click('Continue'); await see('Dashboard'); });
  await step('leaving during generation does not pull you back', async () => { await fill('#topic', 'Second'); await click('Set up course'); await wizardTo('How much do you know'); await finishWizard(); await see('Building your learning plan'); await click('Notes'); await see('private Markdown notebook'); await sleep(6000); await see('private Markdown notebook'); await click('Home'); await until('four plans', () => /Plans\s*8/.test(text())); });
  await step('switching plan during generation', async () => { await fill('#topic', 'Third'); await click('Set up course'); await wizardTo('How much do you know'); await finishWizard(); await click('Home'); await see('Dashboard'); await sleep(6000); await see('Dashboard'); await until('five plans', () => /Plans\s*9/.test(text())); });
  // Notes: "New note" opens a blank note; its title and text save on their own a moment after typing.
  const noteTitle = () => doc().querySelector('input[placeholder="Note title…"]');
  await step('notes add and edit', async () => {
    await click('Notes'); await see('private Markdown notebook'); await click('New note');
    await until('the new note open', () => noteTitle()?.value === 'Untitled note');
    await fill('input[placeholder="Note title…"]', 'My note'); await see('Saving'); await see('Saved'); await sleep(600);
    await visit('/notes'); await until('kept after a reload', () => noteTitle()?.value === 'My note');
    await fill('input[placeholder="Note title…"]', 'Changed'); await see('Saving'); await see('Saved'); await sleep(600);
    await visit('/notes'); await until('the edit kept', () => noteTitle()?.value === 'Changed');
  });
  await step('errors show in the app, not a browser pop-up', async () => {
    const w = F.contentWindow, real = w.fetch;
    w.fetch = (u, o) => (o && o.method === 'POST' && /\/notes$/.test(String(u))) ? Promise.resolve(new w.Response(JSON.stringify({ message: 'Notes are resting' }), { status: 500, headers: { 'Content-Type': 'application/json' } })) : real(u, o);
    try {
      await click('New note');
      await until('error notice', () => notice('Notes are resting'));
    } finally { w.fetch = real; }
  });
  // One click on Delete, then the app's own dialog: no second confirmation on the page.
  await step('note delete', async () => { await click('Delete note'); await answer('Delete note'); await see('Start your study notebook'); });
  await step('back returns home', async () => { await click('Back'); await see('Dashboard'); });
  // The forum: a post is written in the "New discussion" dialog; a post's page has votes and replies.
  await step('forum post, vote, comment', async () => {
    await click('Forum'); await click('New discussion'); await until('composer', () => dialog('New discussion'));
    await fill('#forum-post-title', 'E2E post'); await fill(() => dialog('New discussion').querySelector('textarea'), 'body'); await click('Publish discussion');
    await until('composer closed', () => !dialog('New discussion'));
    await until('post', () => btn('E2E post')); await click('E2E post'); await see('No replies yet');
    const score = () => btn('Upvote').nextElementSibling.textContent;
    await click('Upvote'); await until('score', () => score() === '1'); await click('Upvote'); await until('score 0', () => score() === '0');
    await click('Downvote'); await until('score -1', () => score() === '-1');
    await fill('#new-comment', 'First!'); await click('Post reply'); await see('1 reply'); await see('First!');
  });
  await step('back goes to forum then home', async () => { await click('Back'); await see('New discussion'); await click('Back'); await see('Dashboard'); });
  await step('share a plan', async () => { await click('Help'); await click('Share a plan'); const s = await until('select', () => doc().querySelector('#plan-select')); const first = (await choices(s)).find(t => !t.startsWith('Choose')); await choose(s, first); await sleep(100); const b = await until('share button', () => [...doc().querySelectorAll('form button')].find(x => x.textContent.includes('Share course with community') && !x.disabled)); b.click(); await see('Copy this course'); await click('Home'); });
  await step('tutor answers', async () => { await click('Ask the tutor'); await fill(ask, 'hi'); ask().form.requestSubmit(); await until('answer', () => [...doc().querySelectorAll('strong')].some(x => x.textContent === 'world')); await click('Expand chat'); await see('hi'); await click('Back'); });
  await step('tutor refusal is shown', async () => { if (!ask()) await click('Ask the tutor'); await fill(ask, 'REFUSEME'); await until('ready to send', () => btn('Send message')); ask().form.requestSubmit(); await see('declined'); await click('Close chat'); });
  await step('profile save stays on profile', async () => { await click('Account menu'); await click('Profile'); await settingsTab('Account & Avatar'); await fill('#name', 'Renamed'); await click('Save changes'); await see('updated'); await see('Avatar'); await click('Back'); await see('Dashboard'); });
  await step('settings: theme, delete a plan', async () => { await click('Account menu'); await click('Settings'); await click('Change appearance'); await until('dialog', () => doc().querySelector('[role=dialog]')); await click('Done'); await until('closed', () => !doc().querySelector('[role=dialog]')); if (text().includes('Reset the app')) throw new Error('reset visible'); const dlg = () => doc().querySelector('[role=alertdialog]'); await settingsTab('Courses & Data'); await click('Delete all courses'); await until('dialog', dlg); await see('Export a backup first'); if (!/Cancel/.test(doc().activeElement.textContent)) throw new Error('focus is not on Cancel'); await answer('Cancel');
    { // a failed "Export a backup first" inside the dialog: its notice must be heard and dismissable
      const w = F.contentWindow, real = w.fetch;
      await settingsTab('Courses & Data'); await click('Delete all courses'); await until('dialog', dlg);
      w.fetch = (u, o) => /\/export$/.test(String(u)) ? Promise.resolve(new w.Response(JSON.stringify({ message: 'Export is resting' }), { status: 500, headers: { 'Content-Type': 'application/json' } })) : real(u, o);
      try {
        await click('Export a backup first');
        const note = await until('notice', () => notice('Export is resting')), x = note.querySelector('button');
        if (!x || F.contentWindow.getComputedStyle(x).pointerEvents === 'none') throw new Error('the notice cannot be dismissed while the dialog is open');
        press(x); await until('dismissed', () => !notice('Export is resting')); if (!dlg()) throw new Error('dismissing the notice closed the dialog');
      } finally { w.fetch = real; }
      await answer('Cancel');
    }
    await settingsTab('Courses & Data'); await click('Delete all courses'); await until('dialog', dlg); doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('closed by Escape', () => !dlg());
    await settingsTab('Courses & Data'); await click('Delete all courses'); await until('dialog', dlg); press(dlg().previousElementSibling); await sleep(300); if (!dlg()) throw new Error('a stray click outside answered the question'); await answer('Cancel'); (await until('button Delete T', () => doc().querySelector('button[aria-label="Delete T"]'))).click(); await until('dialog', dlg); if (!dlg().textContent.includes('“T”')) throw new Error('delete dialog does not name the plan'); await modal(dlg()); await answer('Delete plan'); await until('two left', () => doc().querySelectorAll('button[aria-label^="Delete T"]').length === 8); await click('Back'); });
  await step('the look follows the account', async () => {
    const root = () => doc().documentElement, me = async t => (await fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + t } })).json();
    const pick = async (mode, accent) => { if (!btn('Change appearance')) await settingsTab('General'); await click('Change appearance'); await until('dialog', () => doc().querySelector('[role=dialog]')); doc().querySelector(`[role=radio][data-value="${mode}"]`).click(); doc().querySelector(`[data-swatch][data-value="${accent}"]`).click(); await click('Done'); await until('closed', () => !doc().querySelector('[role=dialog]')); };
    try {
      // Chosen while signed in: saved to the account.
      await click('Account menu'); await click('Settings'); await pick('mixed', 'teal');
      let m = await me(testerToken); for (let i = 0; i < 30 && !(m.defaultTheme === 'mixed' && m.accent === 'teal'); i++) { await sleep(200); m = await me(testerToken); }
      if (m.defaultTheme !== 'mixed' || m.accent !== 'teal') throw new Error('Mixed and teal not saved to the account: ' + m.defaultTheme + ' ' + m.accent);
      localStorage.removeItem('theme'); localStorage.removeItem('accent'); await visit('/settings');
      await until('the account brings Mixed back', () => root().dataset.theme === 'mixed' && root().dataset.accent === 'teal');
      await pick('dark', 'green');
      let u = await me(testerToken); for (let i = 0; i < 30 && !(u.defaultTheme === 'dark' && u.accent === 'green'); i++) { await sleep(200); u = await me(testerToken); }
      if (u.defaultTheme !== 'dark' || u.accent !== 'green') throw new Error('not saved to the account: ' + u.defaultTheme + ' ' + u.accent);
      // Another device: this browser forgets the look, and the account brings it back.
      localStorage.removeItem('theme'); localStorage.removeItem('accent'); await visit('/');
      await until('account look applied', () => root().dataset.theme === 'dark' && root().dataset.accent === 'green');
      // A new account with nothing saved keeps this browser's look; switching back in the same tab applies Tester's.
      const r = await (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Robin', email: 'robin' + Date.now() + '@example.invalid', password: 'longenough1' }) })).json();
      if (!r.token) throw new Error('Robin could not sign up: ' + JSON.stringify(r));
      localStorage.setItem('theme', 'dark'); localStorage.setItem('accent', 'pink'); actAs(r.token); await visit('/');
      await until('signed in as Robin', () => btn('Account menu') && text().includes('Robin')); await sleep(800);
      if (root().dataset.theme !== 'dark' || root().dataset.accent !== 'pink') throw new Error('a new account changed the look to ' + root().dataset.theme + ' ' + root().dataset.accent);
      noAct(); await visit('/');
      await until('Tester look again', () => root().dataset.theme === 'dark' && root().dataset.accent === 'green');
      // An account with only an accent saved: signing out and in inside the app applies just that.
      await fetch('/api/users/' + r.user.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.token }, body: JSON.stringify({ accent: 'orange' }) });
      await click('Account menu'); await click('Sign out'); await until('signed out', () => btn('Create your first course'));
      await visit('/login'); await fill('#email', r.user.email); await fill('#password', 'longenough1'); doc().querySelector('form').requestSubmit();
      await until('Robin in, orange accent, the mode left alone', () => btn('Account menu') && root().dataset.accent === 'orange' && root().dataset.theme === 'dark');
      // Arrowing through the accents saves once, not once per step.
      const w = F.contentWindow, real = w.fetch; let saves = 0;
      w.fetch = (u, o) => { if (o && o.method === 'PUT' && /\/api\/users\//.test(String(u))) saves++; return real(u, o); };
      try {
        await click('Appearance'); await until('dialog', () => doc().querySelector('[role=dialog]'));
        const sw = () => doc().activeElement; doc().querySelector('[data-swatch][aria-checked=true]').focus();
        for (let i = 0; i < 3; i++) { sw().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await sleep(60); }
        await sleep(1200); if (saves !== 1) throw new Error('accent saves while arrowing: ' + saves);
        await click('Done'); await until('closed', () => !doc().querySelector('[role=dialog]'));
        // A choice whose save fails is kept, and saved the next time the app opens.
        w.fetch = (u, o) => (o && o.method === 'PUT' && /\/api\/users\//.test(String(u))) ? Promise.resolve(new w.Response('{}', { status: 503 })) : real(u, o);
        await click('Appearance'); await until('dialog', () => doc().querySelector('[role=dialog]'));
        doc().querySelector('[role=radio][data-value="light"]').click(); await sleep(1200);
        await click('Done'); await until('closed', () => !doc().querySelector('[role=dialog]'));
      } finally { w.fetch = real; }
      await visit('/'); await sleep(1500);
      if (root().dataset.theme !== 'light') throw new Error('the unsaved choice was replaced by the old account look');
      let robin = await me(r.token); for (let i = 0; i < 20 && robin.defaultTheme !== 'light'; i++) { await sleep(200); robin = await me(r.token); }
      if (robin.defaultTheme !== 'light') throw new Error('the unsaved choice was not saved at the next open: ' + robin.defaultTheme);
    } finally {
      // Signing out ended Tester's sessions: Tester signs in again, as this browser.
      testerToken = (await login(mail, { credentials: 'same-origin' })).token; await visit('/settings'); await pick('light', 'blue'); await visit('/');
    }
    let back = await me(testerToken); for (let i = 0; i < 30 && back.accent !== 'blue'; i++) { await sleep(200); back = await me(testerToken); }
    if (back.accent !== 'blue' || back.defaultTheme !== 'light') throw new Error('could not put the look back');
  });
  await step('search finds courses, lessons and notes', async () => {
    const r = await (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Sam', email: 'sam' + Date.now() + '@example.invalid', password: 'longenough1' }) })).json();
    if (!r.token) throw new Error('Sam could not sign up: ' + JSON.stringify(r));
    const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.token };
    const L = (t, x) => ({ title: t, concepts: ['c'], contentParts: [{ type: 'explanation', header: 'Part', content: x }] });
    await fetch(`/api/users/${r.user.id}/import`, { method: 'POST', headers: H, body: JSON.stringify({ plans: [{ topic: 'searching', title: 'Search Course: Okavango Edition', autoWrite: false, modules: [{ title: 'Basics', lessons: [L('Alpha', 'The zebra crossing rule'), { ...L('Beta', 'plain words with snake_case names and `__init__`'), exercises: [{ type: 'exercise', exerciseType: 'multiple-choice', question: 'What color is a flamingo?', options: ['pink', 'blue'] }] }] },
      { title: 'Later', lessons: [{ ...L('Gamma', 'zebra again'), contentParts: [{ type: 'explanation', header: 'Part', content: 'zebra again' }, { type: 'image', image: { src: 'https://upload.wikimedia.org/okapi.png', caption: 'An okapi in the forest' } }] }] }] },
      { topic: 'draft', title: 'Draft Course', autoWrite: false, modules: [{ title: 'Drafts', lessons: [{ title: 'Epsilon', concepts: ['c'] }] }] },
      // A damaged lesson (a hand-edited backup) in a course of its own: search must cope, and the app must keep working.
      { topic: 'odd', title: 'Damaged Course', autoWrite: false, modules: [{ title: 'Odd', lessons: [{ title: 'Broken', concepts: ['c'], contentParts: [null, { type: 'explanation', content: 5 }, { type: 'exercise', question: 7, options: { a: 1 } }, { type: 'explanation', content: 'cited', sources: 'x' }, { type: 'image', image: { src: 'https://upload.wikimedia.org/x.png', caption: { x: 1 } } }, { type: 'video', video: 5 }], exercises: [null, { question: 'x', options: 3 }] }] }] }] }) });
    const plan = (await (await fetch(`/api/users/${r.user.id}/plans`, { headers: H })).json()).find(p => p.title.startsWith('Search Course'));
    const note = await (await fetch(`/api/users/${r.user.id}/notes`, { method: 'POST', headers: H, body: JSON.stringify({ title: 'Zebra facts', content: 'stripes (black)' }) })).json();
    actAs(r.token);
    const dlg = () => dialog('Search'), input = () => dlg().querySelector('input');
    const searchBtn = () => doc().querySelector('header button[aria-label^="Search"]');
    const open = async () => { doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); await until('search dialog', () => dlg()); await until('focus in the box', () => doc().activeElement === input()); };
    const query = async q => { await fill(input, q); await sleep(150); };
    const rows = group => [...dlg().querySelectorAll(`[data-group="${group}"] [role=option]`)];
    const key = (target, init) => target.dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { bubbles: true, ...init }));
    try {
      await visit('/'); await until('signed in as Sam', () => btn('Account menu') && text().includes('Sam'));
      if (!searchBtn()) throw new Error('no Search button in the top bar');
      await open(); await query('zebra');
      const lessons = rows('Lessons'), names = lessons.map(li => li.innerText.replace(/\s+/g, ' ').trim());
      if (lessons.length !== 2 || !names[0].startsWith('Alpha') || !names[1].startsWith('Gamma')) throw new Error('lessons: ' + names.join(' | '));
      if (!names[0].includes('zebra crossing') || !lessons[0].querySelector('mark')) throw new Error('no highlighted snippet: ' + names[0]);
      if (!names[1].includes("Opens when you pass Module 1's quiz") || lessons[1].getAttribute('aria-disabled') !== 'true') throw new Error('a locked lesson can be chosen: ' + names[1]);
      if (!names[1].includes('Search Course · Module 2')) throw new Error('a locked row lost its course: ' + names[1]);
      if (dlg().querySelector('button[role=option], [role=option] button')) throw new Error('buttons inside the options');
      const lb = dlg().querySelector('[role=listbox]'); if ([...lb.querySelectorAll('h3, p')].some(e => !e.closest('[role=presentation]'))) throw new Error('the list holds more than options');
      if (!/3 results/.test(dlg().querySelector('[role=status]')?.textContent || '')) throw new Error('no result count for screen readers: ' + dlg().querySelector('[role=status]')?.textContent);
      looks(); // the open dialog follows the design rules too
      await query('basics zebra'); if (rows('Lessons').length !== 1 || !rows('Lessons')[0].innerText.startsWith('Alpha')) throw new Error('a module name does not narrow: ' + rows('Lessons').map(li => li.innerText.slice(0, 20)).join(' | '));
      await query('snake_case'); if (!rows('Lessons').some(li => li.innerText.startsWith('Beta'))) throw new Error('snake_case not found');
      await query('okapi'); if (!rows('Lessons').some(li => li.innerText.startsWith('Gamma'))) throw new Error('captions are not searched');
      await query('epsilon'); if (!rows('Lessons').some(li => /Not written yet/.test(li.innerText))) throw new Error('an unwritten lesson does not say so');
      await query('okavango'); if (!rows('Courses').some(li => li.innerText.includes('Okavango Edition'))) throw new Error('the matched part of the title is hidden');
      if (rows('Lessons').length) throw new Error('a word from the course title alone lists its lessons: ' + rows('Lessons').length);
      await query('__init__'); if (!rows('Lessons').some(li => li.innerText.startsWith('Beta'))) throw new Error('__init__ not found');
      await query('zebra'); key(input(), { key: 'Enter', isComposing: true }); await sleep(300); if (!dlg() || /\/lessons\//.test(at())) throw new Error('Enter while composing picked a result');
      if (!rows('Notes').some(li => li.innerText.includes('Zebra facts'))) throw new Error('note not found');
      await query('stripes ('); if (!rows('Notes').some(li => li.innerText.includes('Zebra facts') && li.querySelector('mark'))) throw new Error('special characters break search');
      await query('flamingo'); if (!rows('Lessons').some(li => li.innerText.startsWith('Beta'))) throw new Error('exercise questions are not searched');
      await query('search course'); if (!rows('Courses').some(li => li.innerText.includes('Search Course'))) throw new Error('course not found');
      await query('qqqq'); if (!dlg().innerText.includes('No matches for “qqqq”.')) throw new Error('no-match message: ' + dlg().innerText.slice(0, 120));
      // On a phone the sheet fits the screen.
      F.style.width = '360px'; await sleep(300); const right = dlg().getBoundingClientRect().right, wide = doc().documentElement.scrollWidth; F.style.width = ''; await sleep(300);
      if (right > 361 || wide > 361) throw new Error('search sheet does not fit a phone: ' + Math.round(right) + 'px');
      // Keys: Ctrl+K by its physical key on any layout; a held-down key doesn't toggle it.
      key(doc(), { key: 'Escape' }); await until('closed', () => !dlg());
      key(doc(), { key: 'л', code: 'KeyK', ctrlKey: true }); await until('opened on a Cyrillic layout', () => dlg());
      key(doc(), { key: 'k', code: 'KeyK', ctrlKey: true, repeat: true }); await sleep(300); if (!dlg()) throw new Error('a held key closed it');
      // Escape closes it and focus goes back to the Search button.
      doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('closed', () => !dlg());
      await until('focus back on Search', () => doc().activeElement === searchBtn());
      // Enter opens the first result.
      await open(); await query('zebra crossing'); input().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await on(/\/lessons\//); await see('zebra crossing');
      // Search never opens over another pop-up, and its Escape closes only search (the book page stays).
      await visit('/settings'); await settingsTab('Courses & Data'); await click('Delete all courses'); await until('confirm', () => doc().querySelector('[role=alertdialog]'));
      doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); await sleep(400);
      if (dlg()) throw new Error('search opened over the confirm dialog'); await answer('Cancel');
      await visit(`/plans/${plan.id}/book`); await open(); doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await until('closed', () => !dlg()); await sleep(400); if (!/\/book$/.test(at())) throw new Error('Escape also left the book page: ' + at());
      // A damaged lesson: its course book and its own page still show, skipping what can't be shown.
      const damaged = (await (await fetch(`/api/users/${r.user.id}/plans`, { headers: H })).json()).find(p => p.title === 'Damaged Course');
      await visit(`/plans/${damaged.id}/book`); await see('Broken');
      await visit(`/plans/${damaged.id}/lessons/${damaged.modules[0].lessons[0].id}`); await until('lesson page', () => doc().querySelector('main h1')?.textContent.includes('Broken'));
      // A note opens Notes at that note.
      await open(); await query('zebra facts'); rows('Notes')[0].click(); await on(/^\/notes$/);
      if (!F.contentWindow.location.search.includes(note.id)) throw new Error('note address: ' + F.contentWindow.location.search);
      const card = await until('note card', () => doc().getElementById('note-' + note.id)); await sleep(600);
      const cr = card.getBoundingClientRect(); if (cr.top < 0 || cr.bottom > F.clientHeight + 1) throw new Error('note not scrolled into view');
      await until('focus on the note', () => card.contains(doc().activeElement));
      // Picking the same note again takes you to it again.
      doc().querySelector('main').scrollTop = 0; searchBtn().focus();
      await open(); await query('zebra facts'); rows('Notes')[0].click(); await until('focus on the note again', () => doc().getElementById('note-' + note.id)?.contains(doc().activeElement));
      // The lesson's "On this page" sidebar: main sections on a rail, practice items only under the one being read.
      const words = n => Array.from({ length: n }, (_, i) => `Sentence ${i} about memory and how it fades over time.`).join('\n\n');
      const P = (header, n) => ({ type: 'explanation', header, content: words(n) });
      await fetch(`/api/users/${r.user.id}/import`, { method: 'POST', headers: H, body: JSON.stringify({ plans: [{ topic: 'memory', title: 'Sidebar Course', autoWrite: false, modules: [{ title: 'Memory', lessons: [{ title: 'Why we forget', concepts: ['c'], contentParts: [
        P('Why forgetting is normal', 30), { type: 'code', header: 'Hidden code heading', content: 'x = 1', language: 'python' }, P('The forgetting curve', 30), P('Worked Example: Forgetting a phone number', 20), P('Pause and Think: What did you forget this week?', 20),
        P('What makes memories stick, and why some of them fade much faster than others do over the years and decades', 30), P('Worked Example: Linking a name to a face', 20), P('Key takeaways', 60)] }, { title: 'Spacing it out', concepts: ['c'] }] }] }] }) });
      const sp = (await (await fetch(`/api/users/${r.user.id}/plans`, { headers: H })).json()).find(x => x.title === 'Sidebar Course');
      await visit(`/plans/${sp.id}/lessons/${sp.modules[0].lessons[0].id}`); await see('Why forgetting is normal');
      const toc = () => doc().querySelector('nav[aria-label="On this page"]');
      const entries = () => [...toc().querySelectorAll('button')], named = t => entries().find(b => b.textContent.includes(t));
      const seen = b => { const c = b.cloneNode(true); c.querySelectorAll('.sr-only').forEach(e => e.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); }; // what's on screen
      const shown = () => entries().map(seen);
      await until('sidebar', () => toc());
      const first = shown();
      if (first.length !== 4 || !first[0].startsWith('Why forgetting') || !first[3].startsWith('Key takeaways') || first.some(t => /Worked Example|Pause and Think/i.test(t))) throw new Error('main sections only: ' + first.join(' | '));
      if (!/1 of 4/.test(toc().textContent)) throw new Error('no "1 of 4": ' + toc().innerText.slice(0, 60));
      if (!named('The forgetting curve').textContent.includes('2 activities')) throw new Error('no practice count on a folded section: ' + named('The forgetting curve').textContent);
      const list = toc().querySelector('ul'); if (list.scrollHeight > list.clientHeight + 1) throw new Error('the sidebar scrolls for a 4-section lesson');
      const long = [...named('What makes memories').querySelectorAll('span')].find(e => e.textContent.startsWith('What makes memories'));
      if (!long || long.getBoundingClientRect().height > 2 * parseFloat(F.contentWindow.getComputedStyle(long).lineHeight) + 2) throw new Error('a long title takes more than two lines');
      named('The forgetting curve').click();
      await until('reading the curve', () => named('The forgetting curve')?.getAttribute('aria-current') === 'location');
      await until('its practice items show', () => named('Forgetting a phone number') && named('What did you forget'));
      const ex = named('Forgetting a phone number');
      if (/Worked Example/i.test(seen(ex))) throw new Error('the prefix is still shown: ' + seen(ex));
      if (!/Worked Example/i.test(ex.textContent)) throw new Error('screen readers lose the prefix: ' + ex.textContent);
      if (!ex.querySelector('svg')) throw new Error('no icon on a practice item');
      if (named('Linking a name to a face')) throw new Error("another section's practice items show");
      if (!/2 of 4/.test(toc().textContent)) throw new Error('no "2 of 4": ' + toc().innerText.slice(0, 60));
      if (!named('Why forgetting is normal').textContent.includes(', read')) throw new Error('a section scrolled past is not marked read');
      if (named('Key takeaways').textContent.includes(', read')) throw new Error('a section ahead is marked read');
      ex.click(); await until('reading the example', () => named('Forgetting a phone number')?.getAttribute('aria-current') === 'location');
      if (!named('What did you forget')) throw new Error('the section folded while reading its example');
      named('Key takeaways').click(); await until('reading the end', () => named('Key takeaways')?.getAttribute('aria-current') === 'location');
      if (!/4 of 4/.test(toc().textContent) || named('Forgetting a phone number')) throw new Error('the end: ' + toc().innerText.slice(0, 80));
      // The lessons drawer uses the same rail: the open lesson ringed, the locked one hollow and read out as locked.
      await click('Lessons'); const drw = await until('drawer', () => dialog('Lessons in this module'));
      const marks = [...drw.querySelectorAll('ol [data-mark]')].map(e => e.dataset.mark);
      if (marks.join() !== 'current,todo') throw new Error('drawer marks: ' + marks.join());
      if (!drw.querySelector('[data-rail-line]')) throw new Error('the drawer has no rail');
      const lockedOne = [...drw.querySelectorAll('ol button')].find(b => b.textContent.includes('Spacing it out'));
      if (!lockedOne || !lockedOne.textContent.includes(', locked')) throw new Error('a locked lesson is not read out as locked: ' + lockedOne?.textContent);
      doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('drawer closed', () => !dialog('Lessons in this module'));
      // Phones and tablets: the sidebar is hidden, and the bottom bar opens the same contents in a sheet.
      const sheet = () => dialog('On this page');
      const opener = () => doc().querySelector('[aria-label="Lesson navigation"] button[aria-haspopup="dialog"]');
      doc().getElementById('part-0').scrollIntoView(); await sleep(200);
      for (const w of [390, 800]) {
        F.style.width = w + 'px'; await sleep(300);
        try {
          if (toc().getClientRects().length) throw new Error('the sidebar shows at ' + w + 'px');
          if (!opener() || !opener().getClientRects().length || !/1 of 4/.test(opener().textContent)) throw new Error('no contents button at ' + w + 'px: ' + opener()?.textContent);
          fits(); opener().click(); const sh = await until('contents sheet', () => sheet());
          await modal(sh);
          const rows = [...sh.querySelectorAll('[data-toc]')].map(seen);
          if (rows.length !== 4 || !rows[1].startsWith('The forgetting curve')) throw new Error('sheet entries: ' + rows.join(' | '));
          [...sh.querySelectorAll('[data-toc]')].find(b => b.textContent.includes('The forgetting curve')).click();
          await until('sheet closed', () => !sheet()); await until('reading the curve on a phone', () => /2 of 4/.test(opener().textContent));
          await until('focus on the chosen section', () => doc().activeElement?.textContent === 'The forgetting curve' && doc().activeElement.closest('[id^="part-"]'));
          opener().click(); await until('sheet again', () => sheet());
          doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('Escape closes the sheet', () => !sheet());
          await until('Escape gives focus back to the button', () => doc().activeElement === opener());
          opener().click(); await until('sheet once more', () => sheet());
          press(sheet().previousElementSibling); await until('a tap outside closes the sheet', () => !sheet());
          if (frozen()) throw new Error('the page stays frozen after a tap outside');
          doc().getElementById('part-0').scrollIntoView(); await sleep(300);
        } finally { F.style.width = ''; await sleep(300); }
      }
      if (opener() && opener().getClientRects().length) throw new Error('the contents button shows on a wide screen');
      for (const w of [360, 320]) {
        F.style.width = w + 'px'; await sleep(300);
        try {
          const fin = [...doc().querySelectorAll('[aria-label="Lesson navigation"] button')].filter(b => b.getClientRects().length).pop(), o = opener().getBoundingClientRect(), f = fin.getBoundingClientRect();
          if (o.right > f.left + 0.5 || f.right > w + 0.5) throw new Error(`the bottom bar's buttons collide at ${w}px: ${Math.round(o.right)} > ${Math.round(f.left)}`);
        } finally { F.style.width = ''; await sleep(300); }
      }
      F.style.width = '800px'; await sleep(300); opener().click(); await until('sheet before widening', () => sheet());
      F.style.width = ''; await until('widening closes the sheet', () => !sheet()); await sleep(200);
      if (frozen()) throw new Error('the page stays frozen after widening');
      // The course book's contents: written lessons are links into the book, finished ones get a tick.
      await visit(`/plans/${sp.id}/book`); const contents = await until('book contents', () => doc().querySelector('nav[aria-label="Contents"]'));
      const link = [...contents.querySelectorAll('a')].find(a => a.textContent.includes('Why we forget'));
      if (!link) throw new Error('a written lesson is not a link in the contents');
      if ([...contents.querySelectorAll('a')].some(a => a.textContent.includes('Spacing it out'))) throw new Error('an unwritten lesson is a link');
      link.click();
      const target = [...doc().querySelectorAll('section h2')].find(h => h.textContent === 'Why we forget');
      await until('the link jumps to the lesson', () => { const t = target.getBoundingClientRect().top; return t > -2 && t < F.clientHeight / 2; });
      if (doc().activeElement !== target) throw new Error('focus did not move to the lesson');
      F.style.width = '390px'; await sleep(300);
      try {
        doc().querySelector('nav[aria-label="Contents"]').scrollIntoView(); await sleep(200); link.click();
        const bar = doc().querySelector('.book-toolbar');
        await until('below the toolbar on a phone', () => { const t = target.getBoundingClientRect().top; return t >= bar.getBoundingClientRect().bottom - 0.5 && t < F.clientHeight / 2; });
      } finally { F.style.width = ''; await sleep(300); }
      await fetch(`/api/plans/${sp.id}/lessons/${sp.modules[0].lessons[0].id}/complete`, { method: 'POST', headers: H });
      await visit(`/plans/${sp.id}/book`); const c2 = await until('book contents again', () => doc().querySelector('nav[aria-label="Contents"]'));
      const lessonRows = [...c2.querySelectorAll('ol ol li')], done = lessonRows.find(li => li.textContent.includes('Why we forget'));
      if (!done.querySelector('a')?.textContent.includes(', finished') || !done.querySelector('svg')) throw new Error('a finished lesson has no tick in its link: ' + done.textContent);
      if (lessonRows.find(li => li.textContent.includes('Spacing it out')).textContent.includes('finished')) throw new Error('an unfinished lesson is ticked');
      // ...and the drawer now reads the first lesson as finished and the second as open.
      await visit(`/plans/${sp.id}/lessons/${sp.modules[0].lessons[0].id}`); await click('Lessons');
      const d2 = await until('drawer after finishing', () => dialog('Lessons in this module'));
      const b2 = [...d2.querySelectorAll('ol button')];
      if (!b2[0].textContent.includes(', finished') || b2[1].textContent.includes(', locked')) throw new Error('drawer after finishing: ' + b2.map(b => b.textContent).join(' | '));
      doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('drawer closed again', () => !dialog('Lessons in this module'));
    } finally { noAct(); await visit('/'); }
  });
  // Learning tools — Teach it back, Highlights, Listen, Weak spots — as Lee: a new learner with one written lesson and a quiz.
  let lee = null;
  const asLee = async fn => { actAs(lee.token); try { await fn(testerToken); } finally { noAct(); } };
  const leeLesson = () => `/plans/${lee.plan.id}/lessons/${lee.plan.modules[0].lessons[0].id}`;
  const leePlan = async () => { lee.plan = (await (await fetch(`/api/users/${lee.id}/plans`, { headers: lee.H })).json()).find(p => p.title === 'Memory Course'); };
  const patient = async (what, fn, seconds = 40) => { for (let i = 0; i < seconds * 5; i++) { try { const v = await fn(); if (v) return v; } catch (e) { /* not yet */ } await sleep(200); } throw new Error('timed out: ' + what); };
  await step('learning tools: teach it back', async () => {
    const r = await (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Lee', email: 'lee' + Date.now() + '@example.invalid', password: 'longenough1' }) })).json();
    if (!r.token) throw new Error('Lee could not sign up: ' + JSON.stringify(r));
    lee = { token: r.token, id: r.user.id, H: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + r.token } };
    const filler = n => Array.from({ length: n }, (_, i) => `Line ${i} about memory and practice.`).join('\n\n');
    const P = (header, content) => ({ type: 'explanation', header, content });
    const Q = k => ({ question: `Question ${k} about memory?`, options: [`Right ${k}`, `Wrong ${k}b`, `Wrong ${k}c`, `Wrong ${k}d`], correctOptionIndex: 0, explanation: 'Because.' });
    await fetch(`/api/users/${lee.id}/import`, { method: 'POST', headers: lee.H, body: JSON.stringify({ plans: [{ topic: 'memory', title: 'Memory Course', autoWrite: false, modules: [{ title: 'Memory', quiz: [1, 2, 3, 4].map(Q), lessons: [
      { title: 'Forgetting', concepts: ['c'], contentParts: [P('Why we forget', 'We forget **most of a list** within a day, unless we test ourselves.\n\n' + filler(6)), { type: 'code', content: 'print("spaced")', language: 'python' },
        P('The curve', 'Forgetting **slows down** over time.\n\n' + filler(6)), P('Try it now', 'Say it out loud to someone.'), P('Key takeaways', 'Test yourself often.\n\n' + filler(12))] },
      { title: 'Spacing', concepts: ['c'] }] }] }] }) });
    await leePlan(); if (!lee.plan) throw new Error('the course was not imported');
    await asLee(async () => {
      await visit(leeLesson()); await see('Why we forget');
      const sec = await until('a Teach it back section', () => [...doc().querySelectorAll('section')].find(x => x.querySelector('h2')?.textContent.trim() === 'Teach it back'));
      const status = () => sec.querySelector('[role=status]')?.textContent || '', check = () => [...sec.querySelectorAll('button')].find(b => b.textContent.trim() === 'Check my explanation').click();
      const calls = async () => Number(await (await fetch('/count')).text());
      const short = await fetch(`/api/plans/${lee.plan.id}/lessons/${lee.plan.modules[0].lessons[0].id}/teach-back`, { method: 'POST', headers: lee.H, body: JSON.stringify({ explanation: 'only five words in here' }) });
      if (short.status !== 400) throw new Error('the server took a too-short explanation: ' + short.status);
      await fill('#teach-back', 'Forgetting is fast at first'); const before = await calls(); check();
      await until('too short', () => sec.textContent.includes('Write at least 15 words')); await sleep(500);
      if (await calls() !== before) throw new Error('a too-short explanation reached Claude');
      const mine = 'We forget most of a new list within a day, then forgetting slows down, so testing yourself again and again keeps it.';
      await fill('#teach-back', mine); check();
      await until('the check', () => ['Mostly there', 'You named the main idea', 'How forgetting slows over time', 'Add one example.'].every(t => status().includes(t)));
      if (sec.querySelector('#teach-back').value !== mine) throw new Error('the explanation was not kept');
      [...sec.querySelectorAll('button')].find(b => b.textContent.trim() === 'Try again').click();
      await until('the result cleared', () => !status().includes('Mostly there'));
      if (sec.querySelector('#teach-back').value !== mine) throw new Error('Try again lost the explanation');
      if (!btn('Finish')) throw new Error('finishing the lesson is no longer offered');
    });
  });
  await step('learning tools: highlights', async () => {
    if (!lee) throw new Error('no learner (the teach-back step failed first)');
    await asLee(async tester => {
      const w = F.contentWindow, QUOTE = 'forget most of a list within';
      const marks = () => [...doc().querySelectorAll('mark[data-highlight]')], marked = () => marks().map(m => m.textContent).join('');
      const tab = async () => { await visit('/notes'); press(await until('the Highlights tab', () => [...doc().querySelectorAll('[role=tab]')].find(t => t.textContent.trim() === 'Highlights'))); };
      await visit(leeLesson()); await see('Why we forget');
      // A selection across plain and bold text.
      const p = await until('the first paragraph', () => [...doc().querySelectorAll('#part-0 p')].find(x => x.textContent.startsWith('We forget most of a list')));
      const range = doc().createRange(); range.setStart(p.firstChild, 3); range.setEnd(p.querySelector('strong').nextSibling, 7);
      const sel = w.getSelection(); sel.removeAllRanges(); sel.addRange(range); p.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true }));
      const bar = await until('the highlight toolbar', () => doc().querySelector('[role=toolbar][aria-label="Highlight"]'));
      [...bar.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add note').click();
      await fill('#highlight-note', 'remember this'); await click('Save');
      await until('the passage is marked', () => marked() === QUOTE);
      const id = marks()[0].dataset.highlight;
      await visit(leeLesson()); await until('marked after a reload', () => marked() === QUOTE);
      marks()[0].click(); await until('its note', () => doc().querySelector('#highlight-note')?.value === 'remember this');
      doc().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('the note closed', () => !doc().querySelector('#highlight-note'));
      marks()[0].click(); await until('the note again', () => doc().querySelector('#highlight-note'));
      doc().querySelector('main h1').dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true })); await until('a tap outside closes it', () => !doc().querySelector('#highlight-note'));
      // A highlight that starts exactly where bold text starts (a double-clicked term) can be reached by keyboard.
      const strong = await until('the bold term', () => doc().querySelector('#part-2 strong'));
      const r2 = doc().createRange(); r2.setStart(strong.firstChild, 0); r2.setEnd(strong.firstChild, strong.firstChild.length);
      { const now = F.contentWindow.getSelection(); now.removeAllRanges(); now.addRange(r2); } strong.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true })); // this page's selection (the page was reloaded)
      const bar2 = await until('the toolbar for the term', () => doc().querySelector('[role=toolbar][aria-label="Highlight"]'));
      [...bar2.querySelectorAll('button')].find(b => b.textContent.trim() === 'Highlight').click();
      const termMark = await until('the term is marked', () => marks().find(m => m.textContent === 'slows down'));
      const focusable = doc().querySelector(`mark[data-highlight="${termMark.dataset.highlight}"][tabindex="0"]`);
      if (!focusable) throw new Error('the highlight on the bold term cannot be reached by keyboard');
      focusable.focus(); focusable.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await until('Enter opens its note', () => doc().querySelector('#highlight-note'));
      doc().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('closed', () => !doc().querySelector('#highlight-note'));
      await fetch('/api/highlights/' + termMark.dataset.highlight, { method: 'DELETE', headers: lee.H });
      // The same words with different text around them are not the passage: never marked, and Notes says it changed.
      const L = `/api/plans/${lee.plan.id}/lessons/${lee.plan.modules[0].lessons[0].id}/highlights`;
      const stray = await (await fetch(L, { method: 'POST', headers: lee.H, body: JSON.stringify({ part: 0, quote: 'about memory', prefix: 'zzzz zzzz ', suffix: ' qqqq qqqq' }) })).json();
      await visit(leeLesson()); await until('marked again', () => marked() === QUOTE);
      if (marks().some(m => m.dataset.highlight === stray.id)) throw new Error('a highlight landed on the same words in another place');
      await tab(); await until('listed', () => text().includes('about memory')); if (!text().includes('This passage changed')) throw new Error('Notes does not say the passage changed');
      await fetch('/api/highlights/' + stray.id, { method: 'DELETE', headers: lee.H });
      // A highlight far down the lesson: "Open in lesson" scrolls to it.
      const far = await (await fetch(L, { method: 'POST', headers: lee.H, body: JSON.stringify({ part: 4, quote: 'Test yourself often.', prefix: '', suffix: '' }) })).json();
      await tab(); const farItem = await until('the far highlight listed', () => [...doc().querySelectorAll('main li')].find(li => li.textContent.includes('Test yourself often.')));
      [...farItem.querySelectorAll('a')].find(a => a.textContent.trim().startsWith('Open in lesson')).click(); await on(/\/lessons\//);
      await until('scrolled to the far passage', () => { const m = doc().querySelector(`mark[data-highlight="${far.id}"]`); if (!m) return false; const b = m.getBoundingClientRect(); return b.top >= 0 && b.bottom <= F.clientHeight; });
      await fetch('/api/highlights/' + far.id, { method: 'DELETE', headers: lee.H });
      // Notes → Highlights, and back to the passage.
      await tab(); await until('the highlight is listed', () => text().includes(QUOTE) && text().includes('remember this'));
      await click('Open in lesson'); await on(/\/lessons\//);
      if (!F.contentWindow.location.search.includes(id)) throw new Error('the address does not name the highlight');
      await until('the passage in view', () => { const m = marks()[0]; if (!m) return false; const b = m.getBoundingClientRect(); return b.top >= 0 && b.bottom <= F.clientHeight; });
      // Private: another account can't change or delete it.
      for (const method of ['PUT', 'DELETE']) { const other = await fetch('/api/highlights/' + id, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tester }, body: method === 'PUT' ? JSON.stringify({ note: 'x' }) : undefined }); if (other.status !== 404) throw new Error(`another account's ${method} answered ${other.status}`); }
      // A backup keeps it, on the re-created lesson.
      const backup = await (await fetch(`/api/users/${lee.id}/export`, { headers: lee.H })).json();
      // A damaged date in a hand-edited backup is skipped over, not a failed import.
      const bl = backup.plans.find(p => p.title === 'Memory Course').modules[0].lessons[0]; bl.highlights = [...(bl.highlights || []), { part: 0, quote: 'not in this lesson at all', createdAt: 1e300 }];
      const imp = await fetch(`/api/users/${lee.id}/import`, { method: 'POST', headers: lee.H, body: JSON.stringify(backup) }); await leePlan();
      if (!imp.ok) throw new Error('a damaged highlight date failed the whole import: ' + imp.status);
      const list = await (await fetch('/api/highlights', { headers: lee.H })).json();
      if (!list.some(h => h.quote === QUOTE && h.note === 'remember this' && h.lessonId === lee.plan.modules[0].lessons[0].id)) throw new Error('the backup lost the highlight: ' + JSON.stringify(list).slice(0, 200));
      const odd = list.find(h => h.quote === 'not in this lesson at all');
      if (odd && !(odd.createdAt > 0 && odd.createdAt <= Date.now() + 60000)) throw new Error('a damaged date was kept: ' + odd.createdAt);
      if (odd) await fetch('/api/highlights/' + odd.id, { method: 'DELETE', headers: lee.H }); // test data only
      // A rewrite that drops the passage: the highlight stays, marked changed, and nothing else gets marked.
      await visit(leeLesson()); await until('marked after the import', () => marked() === QUOTE);
      await click('Check against the web'); await answer('Rewrite lesson'); await patient('the rewritten lesson', () => text().includes('hello researched'));
      await until('no mark on the new text', () => marks().length === 0);
      await tab(); await see('This passage changed');
      // The old version back: marked again.
      await visit(leeLesson()); await click('Switch to the other version'); await patient('marked again', () => marked() === QUOTE, 15);
      // Removed from Notes: gone everywhere.
      await tab(); await until('listed', () => text().includes(QUOTE)); await click('Remove'); await until('none left', () => text().includes('Build your highlight library')).catch(() => { throw new Error('still listed: ' + (doc().querySelector('[role=tabpanel]')?.innerText || '').slice(0, 200)); });
      await visit(leeLesson()); await see('Why we forget'); await sleep(500); if (marks().length) throw new Error('a removed highlight is still marked');
    });
  });
  await step('highlights: a selection that starts on a heading', async () => {
    if (!lee) throw new Error('no learner (the teach-back step failed first)');
    await asLee(async () => {
      const w = F.contentWindow;
      await visit(leeLesson()); await see('Why we forget');
      // Selected from the section's heading into its first words: the bar is offered, and the heading is left out.
      const h = await until('the first heading', () => doc().querySelector('#part-0 h2'));
      const p = [...doc().querySelectorAll('#part-0 p')].find(x => x.textContent.startsWith('We forget most of a list'));
      const range = doc().createRange(); range.setStart(h.firstChild, 0); range.setEnd(p.firstChild, 2);
      const sel = w.getSelection(); sel.removeAllRanges(); sel.addRange(range); p.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true }));
      const bar = await until('the highlight toolbar', () => doc().querySelector('[role=toolbar][aria-label="Highlight"]'));
      [...bar.querySelectorAll('button')].find(b => b.textContent.trim() === 'Highlight').click();
      const mark = await until('the words are marked', () => [...doc().querySelectorAll('#part-0 mark[data-highlight]')].find(m => m.textContent === 'We'));
      if (h.querySelector('mark')) throw new Error('the heading was marked too');
      await fetch('/api/highlights/' + mark.dataset.highlight, { method: 'DELETE', headers: lee.H });
    });
  });
  await step('learning tools: listen', async () => {
    if (!lee) throw new Error('no learner (the teach-back step failed first)');
    await asLee(async () => {
      // (The contents first: a practice heading with no colon keeps its whole name, "Try it now", not "now".)
      await visit(leeLesson()); await see('Why we forget'); doc().getElementById('part-2').scrollIntoView();
      const shown = b => { const c = b.cloneNode(true); c.querySelectorAll('.sr-only').forEach(e => e.remove()); return c.textContent.trim(); };
      await until('"Try it now" under The curve', () => [...doc().querySelectorAll('nav[aria-label="On this page"] [data-toc]')].some(b => shown(b) === 'Try it now'));
      await visit(leeLesson()); await see('Why we forget');
      const w = F.contentWindow, said = [];
      // The device's voice, stood in for: records what it is asked to say and finishes each piece 50 ms later.
      const fake = { gen: 0, speaking: false, paused: false, pending: false, getVoices: () => [], addEventListener() {}, removeEventListener() {}, pause() {}, resume() {},
        speak(u) { said.push(u); const g = fake.gen; setTimeout(() => { if (g === fake.gen && u.onend) u.onend(new w.Event('end')); }, 50); }, cancel() { fake.gen++; } };
      Object.defineProperty(w, 'speechSynthesis', { configurable: true, value: fake });
      localStorage.setItem('listen-voice', 'device'); // (this step is about the device's own voice)
      // Speech starts inside the tap (iPhones and iPads stay silent otherwise).
      { const b = await until('the Listen button', () => btn('Listen')); const n0 = said.length; b.click(); if (said.length === n0) throw new Error('nothing was started during the tap'); }
      const real = () => said.filter(u => u.text.trim());
      const player = await until('the player', () => doc().querySelector('[role=region][aria-label="Listening"]'));
      await until('reading from the top', () => real().length >= 2);
      if (real()[0].text !== 'Why we forget' || !real()[1].text.startsWith('We forget most of a list')) throw new Error('read first: ' + real().slice(0, 2).map(u => u.text).join(' | '));
      if (!doc().querySelector('[data-reading]')) throw new Error('the passage being read is not marked');
      [...player.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Pause').click(); await sleep(100);
      const n = said.length; await sleep(400); if (said.length !== n) throw new Error('pausing kept reading');
      [...player.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Play').click(); await until('reading again', () => said.length > n);
      await until('the code is skipped, said so', () => said.some(u => u.text === 'Code example, skipped.'));
      if (said.some(u => u.text.includes('print('))) throw new Error('the code itself was read out');
      await choose(player.querySelector('#listen-speed'), '1.5');
      await until('faster', () => said.some(u => u.rate === 1.5));
      const g = fake.gen; await click('Notes'); await on(/^\/notes$/); await until('stopped on leaving', () => fake.gen > g);
      { const n2 = said.length; await sleep(400); if (said.length !== n2) throw new Error('still reading after leaving the lesson'); }
      // A device whose voice fails: the player stops and says so, rather than racing through the lesson.
      w.history.back(); await see('Why we forget');
      const tried = [];
      Object.defineProperty(w, 'speechSynthesis', { configurable: true, value: { ...fake, speak(u) { tried.push(u); setTimeout(() => u.onerror && u.onerror(Object.assign(new w.Event('error'), { error: 'synthesis-failed' })), 30); }, cancel() {} } });
      await click('Listen'); await until('says there is no voice', () => doc().querySelector('[role=region][aria-label="Listening"]')?.textContent.includes('No voice'));
      await sleep(500); if (tried.filter(u => u.text.trim()).length > 2) throw new Error('a failing voice raced through the lesson: ' + tried.length);
      await click('Listen'); await until('pressing Listen again closes the player', () => !doc().querySelector('[role=region][aria-label="Listening"]'));
      await click('Notes'); await on(/^\/notes$/);
    });
  });
  await step('listen: the contents follow the voice', async () => {
    if (!lee) throw new Error('no learner (the teach-back step failed first)');
    await asLee(async () => {
      localStorage.setItem('listen-voice', 'device');
      await visit(leeLesson()); await see('Why we forget');
      const w = F.contentWindow, nav = await until('On this page', () => doc().querySelector('nav[aria-label="On this page"]'));
      // A voice that takes 400 ms a piece, and a page left where it is: the voice moves on, the page doesn't scroll.
      Object.defineProperty(w, 'speechSynthesis', { configurable: true, value: { gen: 0, speak(u) { const g = this.gen; setTimeout(() => { if (g === this.gen && u.onend) u.onend(new w.Event('end')); }, 400); }, cancel() { this.gen++; }, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {} } });
      doc().querySelector('#part-0')?.closest('.page')?.scrollTo(0, 0); await sleep(300);
      const sections = [...nav.querySelectorAll(':scope > ul > li > button[data-toc]')].map(b => Number(b.dataset.toc));
      if (sections.length < 2) throw new Error('the test lesson has fewer than 2 sections');
      // The section a passage is in: the last section starting before it on the page.
      const sectionOf = el => { let n = 0; sections.forEach((id, k) => { const start = doc().getElementById(`part-${id}`); if (start && (start === el || start.contains(el) || start.compareDocumentPosition(el) & w.Node.DOCUMENT_POSITION_FOLLOWING)) n = k; }); return n; };
      const shown = () => Number((nav.textContent.match(/(\d+) of \d+/) || [])[1]) - 1;
      try {
        await click('Listen');
        const later = await until('the voice in a later section', () => { const el = doc().querySelector('[data-reading]'); return el && sectionOf(el) >= 1 ? el : null; });
        await sleep(150);
        const want = sectionOf(doc().querySelector('[data-reading]') || later);
        if (shown() !== want) throw new Error(`the voice is in section ${want + 1}, the contents say ${shown() + 1}`);
        await click('Listen');
      } finally { localStorage.removeItem('listen-voice'); }
    });
  });
  await step('learning tools: listen with a Kokoro voice', async () => {
    if (!lee) throw new Error('no learner (the teach-back step failed first)');
    await asLee(async () => {
      localStorage.removeItem('listen-voice');
      await visit(leeLesson()); await see('Why we forget');
      const w = F.contentWindow, P = w.HTMLMediaElement.prototype, realPlay = P.play, realPause = P.pause;
      // The site's own rules must let the audio load (a blocked clip never plays for real).
      const blocked = []; doc().addEventListener('securitypolicyviolation', e => blocked.push(e.violatedDirective + ' ' + e.blockedURI));
      // The audio, stood in for: play() "plays" for 300 ms and then ends; each play is recorded with its source and speed.
      // (A moment of silence played in the Listen tap, to unlock audio on iPhones, is not a paragraph.)
      const played = []; let gen = 0, el = null;
      P.play = function () { el = this; const g = ++gen; if (!this.src.startsWith('data:')) played.push({ src: this.src, rate: this.playbackRate }); setTimeout(() => { if (g === gen) el.dispatchEvent(new w.Event('ended')); }, 300); return Promise.resolve(); };
      P.pause = function () { gen++; };
      // A device voice is there too, but a Kokoro voice is the first choice.
      const said = [];
      Object.defineProperty(w, 'speechSynthesis', { configurable: true, value: { speak(u) { said.push(u); setTimeout(() => u.onend && u.onend(new w.Event('end')), 30); }, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {} } });
      const count = async () => Number(await (await fetch('/tts-count')).text());
      const stats = async () => (await fetch('/tts-stats')).json();
      const waitFor = async (what, test) => { for (let i = 0; i < 100; i++) { if (await test()) return; await sleep(100); } throw new Error('timed out: ' + what); };
      const ctl = (player, label) => [...player.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === label);
      try {
        // The speech service at its real pace (made more slowly than it plays): what is heard next is asked for first,
        // only a little is asked ahead, and what is skipped past is given up.
        await fetch('/tts-slow'); await fetch('/tts-stats', { method: 'DELETE' });
        await click('Listen');
        const player = await until('the player', () => doc().querySelector('[role=region][aria-label="Listening"]'));
        await soft('it says the voice is being prepared', async () => { await until('"Preparing the voice"', () => player.textContent.includes('Preparing the voice')); });
        const voice = await until('the voice menu', () => player.querySelector('#listen-voice'));
        if (!voice.labels?.[0]) throw new Error('the voice menu has no label');
        if (!voice.textContent.includes('Heart')) throw new Error('Kokoro is not the first choice: ' + voice.textContent);
        const names = await choices(voice);
        if (!names.some(n => n.includes('Heart')) || !names.some(n => n.includes('George')) || !names.includes('Device voice')) throw new Error('voices: ' + names.join(', '));
        await until('reading, one part after another', () => played.length >= 2);
        if (said.some(u => u.text.trim())) throw new Error('the device voice spoke too');
        if (!doc().querySelector('[data-reading]')) throw new Error('the passage being read is not marked');
        await soft('what is heard first is asked for first, and little at once', async () => { const st = await stats(); if (st.log[0] !== 'Why we forget' || st.maxInFlight > 2) throw new Error(`first asked: "${st.log[0]}", most at once: ${st.maxInFlight}`); });
        await soft('skipped parts are given up', async () => {
          await fetch('/tts-stats', { method: 'DELETE' });
          for (let i = 0; i < 3; i++) { ctl(player, 'Next paragraph').click(); await sleep(120); }
          await waitFor('a part given up', async () => (await stats()).aborted > 0);
        });
        await fetch('/tts-fast');
        await soft('the audio is allowed to load', async () => { await sleep(300); if (blocked.length || !el || el.error) throw new Error('blocked: ' + (blocked.join(', ') || (el && el.error ? 'media error ' + el.error.code : 'no audio'))); });
        // On a phone the line saying what is read stays readable, and the buttons keep their size.
        await soft('fits a phone', async () => {
          F.style.width = '390px'; await sleep(300);
          try {
            const line = player.querySelector('p'), small = [...player.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width < 40);
            if (line.getBoundingClientRect().width < 150 || small.length) throw new Error(`the line is ${Math.round(line.getBoundingClientRect().width)}px; ${small.length} buttons under 40px`);
          } finally { F.style.width = ''; await sleep(300); }
        });
        // (The test lesson is short: if it has been read to the end by now, start it again.)
        if (ctl(player, 'Play')) { ctl(player, 'Play').click(); await until('reading again from the top', () => ctl(player, 'Pause')); }
        await waitFor('the next part fetched ahead', async () => (await count()) > played.length || !ctl(player, 'Pause'));
        // Pause and Play: the same audio carries on (not fetched or started again).
        ctl(player, 'Pause').click(); await sleep(150); const paused = played.length, src = played[played.length - 1].src;
        await sleep(500); if (played.length !== paused) throw new Error('pausing kept playing');
        ctl(player, 'Play').click(); await until('playing again', () => played.length > paused);
        if (played[paused].src !== src) throw new Error('Play started another paragraph');
        // Speed is the audio's own.
        await choose(player.querySelector('#listen-speed'), '1.25');
        await until('faster', () => played.some(p => p.rate === 1.25));
        // A paragraph heard again isn't fetched again.
        const c2 = await count(); ctl(player, 'Previous paragraph').click(); await sleep(400);
        if (await count() !== c2) throw new Error('a paragraph heard before was fetched again');
        // The speech service stops answering: the device voice takes over, and the player says so. (Another voice,
        // so there is something not yet fetched: the short test lesson may be fetched to its end by now.)
        await fetch('/tts-break');
        await choose(player.querySelector('#listen-voice'), 'George');
        await until('the device voice takes over', () => said.some(u => u.text.trim()) && /device voice is reading/i.test(player.textContent));
        await fetch('/tts-mend');
        await click('Listen'); await until('closed', () => !doc().querySelector('[role=region][aria-label="Listening"]'));
        // No device voice in this browser: Listen is still there (Kokoro), and the menu has no "Device voice".
        Object.defineProperty(w, 'speechSynthesis', { configurable: true, value: undefined });
        await click('Notes'); await on(/^\/notes$/); w.history.back(); await see('Why we forget');
        await click('Listen');
        const menu = await until('the voice menu again', () => doc().querySelector('#listen-voice'));
        if ((await choices(menu)).includes('Device voice')) throw new Error('"Device voice" offered with no device voice');
        await click('Listen');
        flush();
      } finally { P.play = realPlay; P.pause = realPause; await fetch('/tts-mend'); await fetch('/tts-fast'); localStorage.removeItem('listen-voice'); }
    });
  });
  await step('learning tools: weak spots', async () => {
    if (!lee) throw new Error('no learner (the teach-back step failed first)');
    await asLee(async () => {
      const mod = lee.plan.modules[0];
      const res = await fetch(`/api/plans/${lee.plan.id}/modules/${mod.id}/quiz/result`, { method: 'POST', headers: lee.H, body: JSON.stringify({ answers: [0, 0, 1, 1] }) });
      if (!res.ok) throw new Error('the quiz result answered ' + res.status);
      // Answered right at once, before they are due: practice, which must not count towards leaving the list.
      for (const k of [2, 3]) await fetch(`/api/review/${mod.id}/${k}`, { method: 'POST', headers: lee.H, body: JSON.stringify({ answer: `Right ${k + 1}` }) });
      await visit('/'); await until('the dashboard card', () => [...doc().querySelectorAll('main section')].find(x => x.textContent.includes('Weak spots') && x.textContent.includes('2 questions')));
      // The menu counts them like Review: on the closed Insights heading, then on the item once it is open.
      const nav = doc().querySelector('[role=navigation][aria-label="Main"]');
      const insights = [...nav.querySelectorAll('button[aria-expanded]')].find(b => /^Insights/i.test(b.textContent.trim()));
      if (!insights) throw new Error('no Insights heading in the menu');
      if (insights.getAttribute('aria-expanded') === 'true') insights.click();
      await until('the count on the closed heading', () => insights.getAttribute('aria-expanded') === 'false' && insights.getAttribute('aria-label') === 'Insights, 2 waiting' && /2$/.test(insights.textContent.trim()));
      insights.click();
      const link = await until('Weak spots in the menu', () => [...nav.querySelectorAll('a')].find(a => a.textContent.trim().startsWith('Weak spots')));
      if (link.getAttribute('aria-label') !== 'Weak spots, 2 to work on' || !/2$/.test(link.closest('li').textContent.trim())) throw new Error('the Weak spots item reads: ' + link.getAttribute('aria-label') + ' / ' + link.textContent.trim());
      const items = () => [...doc().querySelectorAll('main li[data-weak]')];
      await visit('/weak-spots'); await until('two weak spots', () => items().length === 2);
      if (!items().every(li => /Right [34]/.test(li.textContent)) || !text().includes('Memory Course')) throw new Error('weak spots: ' + items().map(li => li.textContent.slice(0, 60)).join(' | '));
      [...items()[0].querySelectorAll('button')].find(b => b.textContent.trim() === 'Explain why').click();
      await until('the explanation', () => items()[0].querySelector('[role=status]')?.textContent.trim() === 'ok');
      // Practising before a question is due doesn't move it; once due, two right answers in a row clear it.
      const practise = async () => {
        await visit('/weak-spots'); await click('Practice these'); await on(/^\/review$/);
        if (!F.contentWindow.location.search.includes('weak=1')) throw new Error('practice is not the weak spots session');
        await see('0 / 2 cleared');
        for (let k = 0; k < 2; k++) {
          const opt = await until('a right answer', () => [...doc().querySelectorAll('main button')].find(b => /Right [34]/.test(b.textContent) && !b.disabled));
          opt.click(); await until('checked', () => btn('Next') || btn('Finish')); (btn('Next') || btn('Finish')).click(); await sleep(200);
        }
        await see('review cleared');
      };
      await sleep(2500); await practise();
      await visit('/weak-spots'); await until('still two after one right answer', () => items().length === 2);
      await sleep(6500); await practise();
      await visit('/weak-spots'); await until('none after two right answers in a row', () => items().length === 0 && text().includes('No weak spots'));
      if (![...doc().querySelectorAll('main a')].some(a => a.textContent.trim() === 'Go to Review')) throw new Error('the empty page has no way to Review');
    });
  });
  await step('invite: search for people, with privacy settings', async () => {
    if (!lee) throw new Error('no learner (the learning-tools steps failed first)');
    const tester = testerToken;
    const me = async t => (await fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + t } })).json();
    const testerUser = await me(tester);
    const put = body => fetch('/api/users/' + testerUser.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tester }, body: JSON.stringify(body) });
    const privacy = p => put({ privacy: p });
    await put({ name: 'Tester' }); // (an earlier step renamed this account; its name is put back at the end)
    const invites = async () => (await (await fetch('/api/invitations', { headers: { Authorization: 'Bearer ' + tester } })).json()).filter(i => i.planTitle === 'Memory Course').length;
    try {
      await asLee(async () => {
        await visit(`/plans/${lee.plan.id}`); const opener = await until('Invite someone', () => btn('Invite someone')); opener.focus(); opener.click();
        const dlg = await until('the invite pop-up', () => dialog('Invite someone'));
        await modal(dlg);
        const options = () => [...dlg.querySelectorAll('[role=option]')], find = t => options().find(o => o.querySelector('.font-medium')?.textContent.trim() === t); // by the exact name (other suites add a "Feature Tester")
        const search = async q => { await fill('#invite-search', q); await sleep(600); };
        await search('T'); if (options().length) throw new Error('one letter already searches');
        // A search that fails says so (not "No one found").
        const realFetch = F.contentWindow.fetch; F.contentWindow.fetch = () => Promise.reject(new TypeError('offline'));
        await soft('failed search', async () => { try { await search('Tess'); await until('the failed search is said', () => dlg.textContent.includes('Search didn’t work')); } finally { F.contentWindow.fetch = realFetch; } });
        await soft('failed search with an email', async () => { F.contentWindow.fetch = () => Promise.reject(new TypeError('offline')); try { await search('tess@example.invalid'); await until('the failed search is said', () => dlg.textContent.includes('Search didn’t work')); } finally { F.contentWindow.fetch = realFetch; } });
        // Arrow keys keep the highlighted person in view (8 "Zz Scroll" people overflow the list).
        await soft('arrow keys', async () => {
          await search('Zz Scroll'); await until('8 "Zz Scroll" people (made by tests/e2e/people-search.py)', () => options().length >= 8);
          const box = dlg.querySelector('[role=listbox]'), field = doc().querySelector('#invite-search');
          for (let i = 0; i < 7; i++) { field.dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await sleep(60); }
          await sleep(400); const lit = dlg.querySelector('[role=option][aria-selected=true]'), lr = lit?.getBoundingClientRect(), br = box.getBoundingClientRect();
          if (!lit || !lit.textContent.includes('Zz Scroll 8') || lr.bottom > br.bottom + 1 || lr.top < br.top - 1) throw new Error('the highlighted person is out of view: ' + (lit && lit.textContent));
        });
        await search('Tes'); const t = await until('Tester found by name', () => find('Tester'));
        if (options()[0] !== t) throw new Error('a name that starts with what you typed is not first: ' + options().map(o => o.textContent).join(' / ').slice(0, 160));
        if (t.textContent.includes(mail)) throw new Error('the full email is shown');
        if (!/e•+@example\.invalid/.test(t.textContent)) throw new Error('no partial email: ' + t.textContent);
        await search('Lee'); if (find('Lee')) throw new Error('you can find yourself');
        await search('Tes'); (await until('Tester', () => find('Tester'))).click();
        await until('marked invited', () => find('Tester')?.textContent.includes('Invited'));
        if (await invites() !== 1) throw new Error('Tester was not invited once');
        find('Tester').click(); await sleep(500); if (await invites() !== 1) throw new Error('invited twice');
        // Privacy: by name, by email, the email hint, and invites.
        await privacy({ nameSearch: 'nobody' });
        await search('Test'); if (find('Tester')) throw new Error('found by name with that turned off');
        await search(mail.toUpperCase()); await until('found by full email', () => find('Tester'));
        await search(mail.slice(0, 6)); if (find('Tester')) throw new Error('found by part of an email');
        await privacy({ nameSearch: 'everyone', emailHint: false });
        await search('Tester'); const plain = await until('found by name again', () => find('Tester'));
        if (plain.textContent.includes('@')) throw new Error('the email hint shows though hidden');
        await privacy({ emailSearch: 'nobody' });
        await search(mail); if (find('Tester')) throw new Error('found by email with that turned off');
        await search('Teste'); const named = await until('found by name', () => find('Tester')); // (not the next step's query: the same text starts no new search)
        if (named.textContent.includes('Invited')) throw new Error('"Invited" shows on someone who hides their email, so an invite to a typed email gives them away');
        await privacy({ emailSearch: 'everyone', invites: 'nobody' });
        await search('Tester'); if (find('Tester')) throw new Error('someone who takes no invites is offered');
        await search(mail); const fallback = await until('invite by the typed email', () => options().find(o => o.textContent.includes('Invite ' + mail)));
        fallback.click(); await until('the neutral answer', () => dlg.textContent.includes('If they have an account and accept invites'));
        if (await invites() !== 1) throw new Error('an invite reached someone who takes none');
        doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await until('closed', () => !dialog('Invite someone'));
        await soft('focus back', async () => { if (doc().activeElement !== opener) throw new Error('focus did not go back to Invite someone'); });
      });
      // The choices on the Settings page, saved to the account.
      await visit('/settings'); await settingsTab('Account & Privacy'); const sel = await until('Who can find you by name', () => doc().querySelector('#privacy-name'));
      for (const id of ['#privacy-name', '#privacy-email', '#privacy-invites', '#privacy-hint']) if (!doc().querySelector(id)?.labels?.[0]) throw new Error('no label for ' + id);
      const nobody = e => e.textContent.includes('No one'), by = k => doc().querySelector('#privacy-' + k); // what a privacy choice shows
      const pickBy = async (k, v) => { const e = by(k); await choose(e, v === 'nobody' ? 'No one' : k === 'name' ? 'Everyone' : 'Anyone'); };
      {
        const realFetch = F.contentWindow.fetch; let puts = 0;
        F.contentWindow.fetch = (url, o) => (String(url).includes('/api/users/') && o?.method === 'PUT' && puts++ === 0 ? new Promise((_, no) => setTimeout(() => no(new TypeError('offline')), 2500)) : realFetch(url, o));
        await soft('two quick changes', async () => { try {
          await pickBy('name', 'nobody'); await pickBy('email', 'nobody'); if (!nobody(by('name'))) throw new Error('the first save failed before the second choice was made'); await sleep(3500);
          const v = (await me(tester)).privacy;
          if (v?.emailSearch !== 'nobody' || v?.nameSearch !== 'everyone') throw new Error('two quick changes saved as ' + JSON.stringify(v));
          if (nobody(by('name')) || !nobody(by('email'))) throw new Error(`the page shows name ${by('name').textContent}, email ${by('email').textContent}, not what the account has`);
        } finally { F.contentWindow.fetch = realFetch; } });
        await privacy({ nameSearch: 'everyone', emailSearch: 'everyone' }); await visit('/settings'); await settingsTab('Account & Privacy'); await until('the choices again', () => by('email') && !nobody(by('email')));
      }
      await soft('one choice changed twice', async () => {
        const realFetch = F.contentWindow.fetch; let puts = 0;
        F.contentWindow.fetch = (url, o) => { if (String(url).includes('/api/users/') && o?.method === 'PUT') { const n = puts++; if (n === 0) return new Promise(ok => setTimeout(() => ok(realFetch(url, o)), 2500)); if (n === 1) return Promise.reject(new TypeError('offline')); } return realFetch(url, o); };
        try {
          await pickBy('name', 'nobody'); await pickBy('name', 'everyone'); await sleep(4000);
          const v = (await me(tester)).privacy;
          if (nobody(by('name')) !== (v?.nameSearch === 'nobody')) throw new Error(`the page shows ${by('name').textContent} but the account has ${v?.nameSearch}`);
        } finally { F.contentWindow.fetch = realFetch; }
        await privacy({ nameSearch: 'everyone' }); await visit('/settings'); await settingsTab('Account & Privacy'); await until('the choices again', () => by('name') && !nobody(by('name')));
      });
      await pickBy('name', 'nobody');
      let u = await me(tester); for (let i = 0; i < 20 && u.privacy?.nameSearch !== 'nobody'; i++) { await sleep(200); u = await me(tester); }
      if (u.privacy?.nameSearch !== 'nobody') throw new Error('the Settings choice was not saved: ' + JSON.stringify(u.privacy));
      flush();
    } finally { await privacy({ nameSearch: 'everyone', emailSearch: 'everyone', invites: 'everyone', emailHint: true }); await put({ name: testerUser.name }); }
  });
  // Live Meet & Chat (opens on Meet; its Live Chat tab is the chat): a message is typed in the channel's box and sent with
  // Enter; it shows once, even after the next poll.
  const heys = () => [...doc().querySelectorAll('main *')].filter(e => !e.children.length && e.textContent.trim() === 'hey').length;
  await step('live chat', async () => {
    await click('Live Meet'); await settingsTab('Live Chat'); const box = await until('message box', () => doc().querySelector('textarea[placeholder^="Message #"]'));
    await fill('textarea[placeholder^="Message #"]', 'hey'); box.dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until('message shown', () => heys()); await sleep(7000); if (heys() !== 1) throw new Error('shown ' + heys() + ' times');
  });
  await step('reload keeps session', async () => { F.contentWindow.location.reload(); await sleep(1500); await see('Live Meet & Chat'); if (at() !== '/live-chat') throw new Error('moved to ' + at()); await settingsTab('Live Chat'); await until('the message again', () => heys()); F.contentWindow.confirm = noConfirm; });
  await step('expired session signs out', async () => { await click('Notes'); await see('private Markdown notebook'); actAs('bad'); F.contentWindow.alert = () => 0; await click('New note'); await until('sign in', () => doc().querySelector('#password')); if (at() !== '/notes') throw new Error(at()); noAct(); await fill('#email', mail); await fill('#password', 'longenough1'); doc().querySelector('form').requestSubmit(); await see('private Markdown notebook'); });
  await step('sign out', async () => { await click('Account menu'); await click('Sign out'); await until('landing', () => btn('Create your first course')); if (at() !== '/') throw new Error(at()); });
  await step('transcript public signed out', async () => { if (!tr) throw new Error('no transcript issued'); await visit(tr); await see('Verified official record — issued by Learning with AI on'); await see('100%'); await see('<b>Tester</b>'); if (btn('Withdraw')) throw new Error('withdraw shown to the public'); if (!doc().querySelector('meta[name=robots][content*=noindex]')) throw new Error('indexable'); });
  await step('transcript check failing is not called withdrawn', async () => { if (!tr) throw new Error('no transcript issued'); await visit(tr); await see('Verified official record'); F.contentWindow.fetch = () => Promise.resolve(new F.contentWindow.Response('', { status: 503 })); F.contentWindow.history.pushState({}, '', '/transcripts/ZZZZZZZZZZZZ'); F.contentWindow.dispatchEvent(new F.contentWindow.PopStateEvent('popstate')); await see('Could not check this transcript right now'); if (text().includes('withdrawn')) throw new Error('called withdrawn'); });
  await step('transcript withdraw', async () => { if (!tr) throw new Error('no transcript issued'); await visit('/login'); await fill('#email', mail); await fill('#password', 'longenough1'); doc().querySelector('form').requestSubmit(); await until('signed in', () => btn('Account menu')); await visit(tr); await click('Withdraw'); await until('dialog', () => doc().querySelector('[role=alertdialog]')); await modal(doc().querySelector('[role=alertdialog]')); await answer('Withdraw transcript'); await on(/^\/settings/); await visit(tr); await see('No transcript has this code. It may have been withdrawn by its owner.'); });
  // First-run setup: the site has no admin again (run.sh took it away), and run.sh passes the new setup code in the address.
  const setupCode = new URLSearchParams(location.search).get('setup') || '', owner = 'owner' + Date.now() + '@example.invalid';
  const signUp = async c => { await fill('#setup-code', c); await fill('#name', 'Owner'); await fill('#email-register', owner); await fill('#password-register', 'longenough1'); await fill('#confirm-register', 'longenough1'); doc().querySelector('form').requestSubmit(); };
  await step('first-run setup: sign-up', async () => {
    if (!setupCode) throw new Error('run.sh gave no setup code');
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); noAct(); await visit('/login');
    const w = F.contentWindow, real = w.fetch; w.fetch = (u, o) => /\/api\/auth\/signup/.test(String(u)) ? Promise.reject(new w.TypeError('offline')) : real(u, o);
    try { await click('Create account'); await see('Try again'); } finally { w.fetch = real; } // a failed check says so instead of guessing
    await click('Try again'); await see('Setup code (only if you run this site)'); await see('tail -n 1'); looks(); fits();
    await signUp('WRON-GCOD-E234'); await see("isn't right");
    await signUp(setupCode.replace(/-/g, '').toLowerCase()); await see('Your admin account is ready. Sign in to finish setting up.'); if (at() !== '/login') throw new Error('not on sign-in: ' + at());
  });
  await step('first-run setup: add the key', async () => {
    // Test prep: take the saved key away, so the new admin meets the guided screen.
    const t = (await (await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: owner, password: 'longenough1' }) })).json()).token;
    if (!(await fetch('/api/admin/ai/key', { method: 'DELETE', headers: { Authorization: 'Bearer ' + t } })).ok) throw new Error('could not remove the key');
    await fill('#email', owner); await fill('#password', 'longenough1'); doc().querySelector('form').requestSubmit();
    await on(/^\/setup$/); await see('Add your Claude key'); await see('console.anthropic.com'); await settle(); looks(); fits();
    if (!doc().title.startsWith('Add your Claude key')) throw new Error('tab title: ' + doc().title);
    await click('Do this later'); await on(/^\/$/); await see('Finish setting up');
    await visit('/'); await sleep(800); if (at() !== '/') throw new Error('sent back to ' + at() + ' after Do this later'); await settle(); looks();
    await click('Add the key'); await on(/^\/setup$/);
    await fill('#setup-key', 'sk-ant-test-' + '0'.repeat(24)); await click('Save key'); await see('all set'); await settle(); looks(); fits();
    await click('Start your first plan'); await on(/^\/$/); await gone('Finish setting up');
    flush();
  });
  await step('sample course from Help', async () => {
    await visit('/'); await click('Help'); await click('Sample course'); await on(/^\/sample$/); await see('Learn How to Learn');
    await click('Add to my courses'); await on(/^\/plans\/plan-/); await see('Why we forget');
    await visit('/'); await until('Sample label', () => [...doc().querySelectorAll('section[aria-label="Your plans"] li')].some(li => /Sample/.test(li.innerText)));
    await visit('/sample'); await see('Already added to your courses'); if (!btn('Open course')) throw new Error('no Open course');
  });
  await step('admin: who can sign up', async () => {
    const open = async () => (await (await fetch('/api/auth/signup')).json()).inviteOnly === false;
    await visit('/admin'); await settingsTab('Users & Invites'); await see('Who can sign up'); // (the admin page is in tabs)
    await until('the choices loaded', () => doc().querySelector('[role=radio][data-open]:not([aria-disabled])'));
    await click('Invite only'); let shut = false; for (let i = 0; i < 20 && !shut; i++) { shut = !(await open()); if (!shut) await sleep(200); } if (!shut) throw new Error('sign-up did not close');
    await click('Anyone'); const d = await until('confirm', () => doc().querySelector('[role=alertdialog]'));
    if (!d.innerText.includes('use your Claude key')) throw new Error('the warning is missing'); await answer('Open sign-up');
    let ok = false; for (let i = 0; i < 20 && !ok; i++) { ok = await open(); if (!ok) await sleep(200); } if (!ok) throw new Error('sign-up did not open');
    // Keyboard: one tab stop (the checked choice), and the arrow keys move the choice.
    const [inv, any] = doc().querySelectorAll('[role=radiogroup][aria-labelledby="signup-mode"] [role=radio]');
    if (any.tabIndex !== 0 || inv.tabIndex !== -1) throw new Error('not a single tab stop: ' + inv.tabIndex + ' ' + any.tabIndex);
    any.focus(); any.dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    shut = false; for (let i = 0; i < 20 && !shut; i++) { shut = !(await open()); if (!shut) await sleep(200); } if (!shut) throw new Error('ArrowLeft did not choose Invite only');
    if (doc().activeElement !== inv) throw new Error('focus did not follow the choice');
    await click('Anyone'); await until('confirm', () => doc().querySelector('[role=alertdialog]')); await answer('Open sign-up');
    ok = false; for (let i = 0; i < 20 && !ok; i++) { ok = await open(); if (!ok) await sleep(200); } if (!ok) throw new Error('sign-up did not open again');
  });
  await step('admin: branding logo upload', async () => {
    const W = F.contentWindow;
    const put = async (slot, file) => {  // as if the admin chose the file
      const input = await until('the ' + slot + ' file input', () => doc().querySelector(`input[data-slot=${slot}]`));
      const dt = new W.DataTransfer(); dt.items.add(file); input.files = dt.files;
      input.dispatchEvent(new W.Event('change', { bubbles: true }));
    };
    const previews = () => doc().querySelectorAll('[data-preview] img').length;
    const signIn = () => doc().querySelector('[data-preview=sign-in] img')?.getAttribute('src') || '';
    const darkInput = () => doc().querySelector('input[data-slot=logo-dark]');
    await visit('/admin'); await settingsTab('Branding & Features'); await see('White-label branding');
    // Over 10 MB is refused in plain words, before any decoding.
    await put('logo', new W.File([new Uint8Array(10 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' }));
    await until('the over-10 MB message', () => (doc().querySelector('form [role=alert]')?.textContent || '').includes('over 10 MB'));
    // A big phone photo (a JPEG: the same image as a PNG is over 10 MB): decoded, cropped and previewed within 10 s.
    const big = doc().createElement('canvas'); big.width = 4000; big.height = 3000;
    const g = big.getContext('2d'), grad = g.createLinearGradient(0, 0, 4000, 3000);
    grad.addColorStop(0, '#0a6'); grad.addColorStop(1, '#fc3'); g.fillStyle = grad; g.fillRect(0, 0, 4000, 3000);
    const photo = await new Promise(r => big.toBlob(r, 'image/jpeg', 0.9));
    await put('logo', new W.File([photo], 'photo.jpg', { type: 'image/jpeg' }));
    await until('five preview tiles', () => previews() >= 5);
    if (doc().querySelector('form [role=alert]')) throw new Error('the message stayed after a good file');
    const first = signIn();
    // An SVG with only a viewBox (no width or height) still loads.
    await put('logo', new W.File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><rect width="400" height="100" rx="20" fill="#0a6"/></svg>'], 'wordmark.svg', { type: 'image/svg+xml' }));
    await until('the SVG preview', () => signIn() && signIn() !== first);
    // The dark version needs a main logo.
    if (darkInput().disabled) throw new Error('the dark slot is locked with a logo chosen');
    await click('Remove');
    await until('the dark slot locks without a main logo', () => darkInput().disabled);
    await put('logo', new W.File([photo], 'photo.jpg', { type: 'image/jpeg' }));
    await until('five preview tiles again', () => previews() >= 5);
    await click('Save branding');
    await until('the sidebar shows the saved logo', () => doc().querySelector('[data-shell=sidebar] img[src^="/api/branding/logo.png?v="]'));
    await until('the tab icon follows', () => (doc().querySelector('link[rel=icon]')?.getAttribute('href') || '').includes('/api/branding/favicon.png?v='));
    // Back to no logo, so later steps see the unbranded app.
    await click('Remove'); await click('Save branding');
    await until('the default logo is back', () => !doc().querySelector('[data-shell=sidebar] img'));
  });
  await step('help desk: report a problem, and the admin replies', async () => {
    const tester = (await login(mail)).token;
    const menuLink = () => [...doc().querySelectorAll('a')].find(a => a.textContent.includes('Help desk') && a.getClientRects().length);
    try {
      actAs(tester); await visit('/notes');
      await click('Help'); (await until('Help desk in the Help menu', menuLink)).click(); await on(/^\/help-desk$/);
      await until('the page is named in the tab', () => doc().title.startsWith('Help desk'));
      await soft('room on the help desk page', async () => { F.style.width = '2200px'; await sleep(300); try { fits(); } finally { F.style.width = ''; await sleep(300); } }); // (a wide screen: where it showed)
      (await until('the kind', () => [...doc().querySelectorAll('label')].find(l => l.textContent.includes('Something’s broken')))).click();
      await fill('#help-text', 'The quiz button does nothing on my phone.'); await click('Send report');
      await until('sent', () => /\/help-desk\/[\w-]+$/.test(at()) && text().includes('The quiz button does nothing') && text().includes('New'));
      const id = at().split('/').pop();
      await until('the report page is named in the tab', () => /^Your report/.test(doc().title));
      await soft('room on the report page', async () => { F.style.width = '2200px'; await sleep(300); try { fits(); } finally { F.style.width = ''; await sleep(300); } }); // (a wide screen: where it showed)
      if (lee && (await fetch('/api/help/' + id, { headers: lee.H })).status !== 404) throw new Error('someone else can read the report');
      await visit('/help-desk'); const link = await until('the report in the list', () => [...doc().querySelectorAll('main a')].find(a => a.textContent.includes('The quiz button')));
      { const realFetch = F.contentWindow.fetch; F.contentWindow.fetch = () => Promise.reject(new TypeError('offline'));
        await soft('load failure', async () => { try { link.click(); await until('a load failure is said, not "not found"', () => text().includes('couldn’t be loaded') && !text().includes('Report not found')); } finally { F.contentWindow.fetch = realFetch; }
          await click('Try again'); await see('The quiz button does nothing on my phone.'); }); }
      await visit('/help-desk/help-none'); await see('Report not found');
      // The admin: sees it with who sent it and from where, replies, and marks it done.
      noAct(); await visit('/admin'); await settingsTab('Content & Help Desk');
      const desk = await until('Help desk on the Admin page', () => [...doc().querySelectorAll('section')].find(x => x.querySelector('h2, [role=heading][aria-level="2"]')?.textContent.includes('Help desk') && x.textContent.includes('The quiz button')));
      const who = (await (await fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + tester } })).json()).name;
      if (!who || !desk.textContent.includes(who) || !desk.textContent.includes('New')) throw new Error('the admin list: ' + desk.innerText.slice(0, 160));
      await soft('unread read out', async () => { if (![...desk.querySelectorAll('button')].find(b => b.textContent.includes('The quiz button'))?.textContent.includes('Unread')) throw new Error('the unread mark is not read out'); });
      [...desk.querySelectorAll('a, button')].find(b => b.textContent.includes('The quiz button')).click();
      await until('the report, with its page', () => text().includes('/notes') && text().includes('The quiz button does nothing'));
      await fill('#help-reply', 'Thanks, it is fixed in the next update.'); await click('Send reply'); await see('Thanks, it is fixed');
      await choose(doc().querySelector('#help-status'), 'Done');
      // (the list, not the report itself: opening a report marks its reply read)
      for (let i = 0; i < 20; i++) { const r = (await (await fetch('/api/help', { headers: { Authorization: 'Bearer ' + tester } })).json()).find(x => x.id === id); if (r?.status === 'done') break; await sleep(200); }
      // The person: a badge in the Help menu, the reply and the status; the badge goes once read.
      actAs(tester); await visit('/');
      await click('Help'); await until('the badge', () => /1/.test(menuLink()?.textContent || ''));
      menuLink().click(); await on(/^\/help-desk$/); await see('Done');
      (await until('the report', () => [...doc().querySelectorAll('main a')].find(a => a.textContent.includes('The quiz button')))).click();
      await see('Thanks, it is fixed in the next update.');
      await visit('/'); await click('Help'); await sleep(300); if (/\d/.test(menuLink()?.textContent || '')) throw new Error('the badge stays after reading');
      doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      flush();
    } finally { noAct(); }
  });
  out.push(errors.length ? 'ERRORS ' + errors.join(' ; ') : 'no page errors'); out.push('DONE');
  document.getElementById('r').textContent = out.join('\n');
})().catch(e => { document.getElementById('r').textContent = out.join('\n') + '\nCRASH ' + e.message; }).finally(() => fetch('/done')); // lets the page finish loading, so the browser prints it
