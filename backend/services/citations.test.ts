import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkReferences } from './citations';
import { indexedPage } from './materials';

// Pages 1 and 2 are front matter, so the book's printed "1" is the PDF's page 3.
const PAGES: Record<number, string> = {
  1: 'A short biology of plants. Contents. Cells, energy and roots.',
  2: 'Preface. The authors thank their students and the botanical garden.',
  3: 'Printed page 1. Chloroplasts hold chlorophyll, the green pigment that absorbs red and blue light during photosynthesis.',
  4: 'Roots take up water and dissolved minerals through fine root hairs, which multiply the surface touching the soil.',
  5: 'Stomata are small openings on leaves. Guard cells swell and shrink to open and close them, saving water at night.',
  6: 'Glucose made in leaves travels through the phloem to growing tips, fruits and storage tubers such as potatoes.',
};
const page = (n: number) => `[Page ${n}]\n${PAGES[n]}`;
const BOOK = Object.keys(PAGES).map(n => page(Number(n))).join('\n\n');
const GIVEN = [3, 4, 5].map(page).join('\n\n[...]\n\n');
// The rest of a lesson in the book's language: a sentence alone is too little to tell that by.
const REST = { type: 'explanation', content: 'Leaves hold chlorophyll, the green pigment for photosynthesis, while roots take up water and minerals from the soil.' };
const said = (content: string, rest = [REST]) => checkReferences([{ type: 'explanation', content }, ...rest], BOOK, GIVEN).parts[0].content;

test('a right reference stays, whatever the lesson puts around it', () => {
  const t = 'Chlorophyll is the green pigment that absorbs red and blue light (p. 3).\n\nGuard cells open and close the stomata to save water. (pp. 4–5)';
  const r = checkReferences([{ type: 'explanation', content: t }], BOOK, GIVEN);
  assert.equal(r.parts[0].content, t);
  assert.deepEqual([r.kept, r.corrected, r.removed], [2, 0, 0]);
});

test('a reference to the wrong page is corrected to the page that says it', () => {
  assert.equal(said('Root hairs multiply the surface touching the soil (p. 5).'), 'Root hairs multiply the surface touching the soil (p. 4).');
  assert.equal(said('Guard cells swell and shrink to open the stomata, as pages 3-4 show.'), 'Guard cells swell and shrink to open the stomata, as page 5 show.');
});

test('a page the lesson was written from is never taken out, only corrected when another clearly fits', () => {
  for (const t of ['In other words, a plant cannot drink without them (p. 4).', 'On page 5 the authors say:\n\n> Saving water is everything.', 'This matters later (p. 3).']) assert.equal(said(t), t);
});

test('a true page the lesson was not given may still be right', () => {
  assert.equal(said('Glucose travels through the phloem to fruits and tubers (p. 6).'), 'Glucose travels through the phloem to fruits and tubers (p. 6).');
});

test('an invented reference goes, and the sentence still reads well', () => {
  assert.equal(said('Bacteria divide by binary fission every twenty minutes (p. 9999).'), 'Bacteria divide by binary fission every twenty minutes.');
  assert.equal(said('Bacteria divide by binary fission (see p. 9999) quickly.'), 'Bacteria divide by binary fission quickly.');
  assert.equal(said('As shown on page 9999, bacteria divide by binary fission.'), 'As shown in the material, bacteria divide by binary fission.');
  assert.equal(said('Use the quotation from p. 9999 about binary fission in bacteria.'), 'Use the quotation in the material about binary fission in bacteria.');
  assert.equal(said('Bacteria divide by binary fission, p. 9999.'), 'Bacteria divide by binary fission.');
  assert.equal(said('Page 9999 explains binary fission in bacteria.'), 'The material explains binary fission in bacteria.');
  assert.equal(said('Chlorophyll is a green pigment that absorbs blue light (p. 3, p. 9999).'), 'Chlorophyll is a green pigment that absorbs blue light (p. 3).');
});

test('a lesson in another language keeps references to pages it was given', () => {
  const t = 'La clorofila es un pigmento verde que absorbe la luz roja y azul (p. 3). Las raíces toman agua y minerales del suelo mediante pelos finos (p. 4). La glucosa viaja por el floema hacia los frutos (p. 6).';
  assert.equal(said(t, []), t.replace(' (p. 6)', ''));
});

test('the page that was checked is the page that opens', () => {
  const t = said('Chlorophyll is the green pigment that absorbs red and blue light in chloroplasts (p. 1).'); // the printed number
  assert.equal(t, 'Chlorophyll is the green pigment that absorbs red and blue light in chloroplasts (p. 3).');
  assert.match(indexedPage(BOOK, 3)!, /chlorophyll/);
});

test('code, links, other parts and books without pages are left alone', () => {
  const parts = [{ type: 'code', content: 'print("p. 9999")' }, { type: 'explanation', content: 'Run `open p. 9999` or read [page 9999](https://example.com/x).\n\n```\nsee p. 9999\n```' }, { type: 'diagram', content: 'A["p. 9999"]' }, { type: 'explanation' }];
  assert.deepEqual(checkReferences(parts, BOOK, GIVEN).parts, parts);
  const same = [{ type: 'explanation', content: 'Cells divide (p. 12).' }];
  assert.equal(checkReferences(same, 'Plain notes without any pages in them.', 'Plain notes').parts, same);
});

test('a full-size book is checked quickly', () => {
  const long = Array.from({ length: 5000 }, (_, i) => `[Page ${i + 1}]\n${PAGES[(i % 6) + 1].repeat(6)} topic${i}`).join('\n\n');
  const t = performance.now();
  checkReferences([{ type: 'explanation', content: 'Root hairs multiply the surface touching the soil (p. 5). '.repeat(60) }], long, long.slice(0, 24_000));
  assert.ok(performance.now() - t < 2000, `${Math.round(performance.now() - t)} ms`);
});

test('a list of pages is one reference', () => {
  assert.equal(said('Bacteria divide by binary fission (pages 80, 81 and 82).'), 'Bacteria divide by binary fission.');
  assert.equal(said('See pages 80 and 90 about binary fission in bacteria.'), 'See the material about binary fission in bacteria.');
  assert.equal(said('Root hairs multiply the surface that touches the soil (pp. 4, 5).'), 'Root hairs multiply the surface that touches the soil (pp. 4, 5).');
  assert.equal(said('On page 4, 30 drawings of fine root hairs show how they multiply the surface.'), 'On page 4, 30 drawings of fine root hairs show how they multiply the surface.');
});

test('formulas are left alone, and a removed reference that opened a line keeps its capital', () => {
  assert.equal(said('The pressure is $p. 80$ here, and $$p. 80$$ there.'), 'The pressure is $p. 80$ here, and $$p. 80$$ there.');
  assert.equal(said('**Page 80:** bacteria divide by binary fission.'), '**The material:** bacteria divide by binary fission.');
});
