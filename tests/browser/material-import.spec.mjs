import { expect, test } from '@playwright/test';
import { deflateSync } from 'node:zlib';

// Building a course from the learner's own file: big files, scans, cancelling, coming back, and books that are too
// long. Signs in as the learner tests/browser/run.sh made; the files are made here. No course is made, so no AI is asked.
const obj = (dict, data) => (data ? Buffer.concat([Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream')]) : Buffer.from(`<< ${dict} >>`));
const pdf = objects => {
  const out = [Buffer.from('%PDF-1.5\n')], offsets = [];
  let at = out[0].length;
  const add = b => { out.push(b); at += b.length; };
  objects.forEach((o, i) => { offsets.push(at); add(Buffer.from(`${i + 1} 0 obj\n`)); add(o); add(Buffer.from('\nendobj\n')); });
  const xref = at;
  add(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return Buffer.concat(out);
};
const kids = (n, first) => `/Type /Pages /Count ${n} /Kids [${Array.from({ length: n }, (_, i) => `${first + i} 0 R`).join(' ')}]`;
// Pages of text, with `padding` bytes nobody reads.
const textBook = (pages, lines, padding = 0) => pdf([
  obj('/Type /Catalog /Pages 2 0 R'), obj(kids(pages, 6)), obj('/Type /Font /Subtype /Type1 /BaseFont /Helvetica'),
  obj('/Filter /FlateDecode', deflateSync(Buffer.from(`BT /F 4 Tf 20 780 Td 5 TL ${"(Leaves turn light, water and air into sugar, and the plant lives on that sugar.) ' ".repeat(lines)}ET`))),
  obj('/Type /Padding', Buffer.alloc(padding, 120)),
  ...Array.from({ length: pages }, () => obj('/Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F 3 0 R >> >>')),
]);
// Pages that are one picture: a real "scan" of text, drawn by the browser.
const scan = async (browser, pages) => {
  const page = await browser.newPage({ viewport: { width: 1275, height: 900 }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:90px;font:34px/1.5 serif;color:#111;background:#fff">${'Plants make sugar from light, water and air. This is called photosynthesis. It happens in the green parts of a leaf, and the plant lives on the sugar it makes. '.repeat(3)}</body>`);
  const jpeg = await page.screenshot({ type: 'jpeg', quality: 80 });
  await page.close();
  return pdf([
    obj('/Type /Catalog /Pages 2 0 R'), obj(kids(pages, 5)),
    obj('/Type /XObject /Subtype /Image /Width 1275 /Height 900 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', jpeg),
    obj('', Buffer.from('q 612 0 0 432 0 0 cm /I Do Q')),
    ...Array.from({ length: pages }, () => obj('/Type /Page /Parent 2 0 R /MediaBox [0 0 612 432] /Contents 4 0 R /Resources << /XObject << /I 3 0 R >> >>')),
  ]);
};

test('a course can start from a big, scanned or very long file', async ({ browser, playwright, baseURL }) => {
  test.setTimeout(240_000);
  const env = process.env;
  expect(env.LWA_LEARNER_EMAIL, 'run it through tests/browser/run.sh').toBeTruthy();
  const api = await playwright.request.newContext({ baseURL });
  const res = await api.post('/api/auth/login', { data: { email: env.LWA_LEARNER_EMAIL, password: env.LWA_LEARNER_PASSWORD } });
  expect(res.ok(), 'sign-in').toBeTruthy();
  const { token } = await res.json();
  // A run that stopped half-way leaves its file behind, and the page would show it again.
  for (let left; (left = await (await api.get('/api/materials/current', { headers: { Authorization: `Bearer ${token}` } })).json());) await api.delete(`/api/materials/${left.id}`, { headers: { Authorization: `Bearer ${token}` } });
  await api.dispose();
  const view = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await view.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(t => localStorage.setItem('authToken', t), token);

  const choose = (name, buffer) => page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer });
  const empty = page.getByText('Choose a textbook, syllabus PDF, or file');
  const remove = page.getByRole('button', { name: 'Remove the material' });
  const open = async () => { await page.goto('/start'); await expect(page.getByRole('heading', { name: 'Set up your course' })).toBeVisible(); };
  await open();
  await expect(empty).toBeVisible();
  await expect(page.getByText('PDF, scanned PDF, Word (.docx), text or Markdown, up to 100 MB')).toBeVisible();

  // A 20 MB book: three pieces, read whole. Its name becomes the topic.
  await choose('Plant life.pdf', textBook(3, 100, 20_000_000));
  await expect(page.getByText('3 pages', { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#plan-topic')).toHaveValue('Plant life');
  await remove.click();
  await expect(empty).toBeVisible();
  await page.reload();
  await expect(empty).toBeVisible(); // removed for good

  // A scan long enough to watch: progress, waiting at the end, coming back, and cancelling.
  await choose('Old scan.pdf', await scan(browser, 60));
  await expect(page.getByText(/Reading scanned pages · \d+ of 60/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('progressbar')).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^(Next|Continue)/ }).click();
  await expect(page.getByRole('button', { name: 'Waiting for your file to be read' })).toBeDisabled();
  await open();
  await expect(page.getByText(/Reading scanned pages · \d+ of 60/)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#plan-topic')).toHaveValue('Old scan');
  await page.getByRole('button', { name: 'Cancel this file' }).click();
  await expect(empty).toBeVisible();

  // A short scan, read to the end, and once more in another language.
  await choose('Short scan.pdf', await scan(browser, 2));
  await expect(page.getByText('2 of them read from scans', { exact: false })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('combobox', { name: 'Language of the pages' }).click();
  await page.getByRole('option', { name: 'French' }).click();
  await page.getByRole('button', { name: 'Read again' }).click();
  await expect(page.getByText('2 of them read from scans', { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('combobox', { name: 'Language of the pages' })).toHaveText('French');
  if (env.SHOT) await page.screenshot({ path: `${env.SHOT}-${test.info().project.name}.png` });
  await remove.click();

  // Longer than one course can use: it says what was kept.
  await choose('Huge.pdf', textBook(700, 150));
  await expect(page.getByText(/Kept pages 1 to \d+ of 700\. The rest is too long for one course\./)).toBeVisible({ timeout: 60_000 });
  await remove.click();

  // A file that can't be read says why, and leaves room for another.
  await choose('Broken.pdf', Buffer.from('%PDF-1.4 not really a PDF'));
  await expect(page.getByRole('alert')).toHaveText(/That PDF could not be read/, { timeout: 30_000 });
  await expect(empty).toBeVisible();
  await view.close();
  expect(errors).toEqual([]);
});
