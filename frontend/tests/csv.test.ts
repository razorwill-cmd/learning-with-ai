import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, parseFlashcardCsv } from '../src/lib/csv.ts';

test('csvCell neutralizes spreadsheet formula prefixes and quotes RFC 4180 safely', () => {
  assert.equal(csvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(csvCell('+cmd|x'), "'+cmd|x");
  assert.equal(csvCell('-2+3'), "'-2+3");
  assert.equal(csvCell('@HYPERLINK("x")'), `"'@HYPERLINK(""x"")"`);
  assert.equal(csvCell('\t1+1'), "'\t1+1");
  assert.equal(csvCell('plain, value'), '"plain, value"');
  assert.equal(csvCell('plain'), 'plain');
});

test('parseFlashcardCsv handles 3+ column CSV (Anki tags), TSV, semicolons, BOM and multiline quotes', () => {
  const csv = '\uFEFFFront,Back,Tags\r\n"What is, x?","Line 1\nLine 2",tag1 tag2\r\nCapital of France,Paris,geo\r\n';
  const res = parseFlashcardCsv(csv);
  assert.equal(res.error, undefined);
  assert.deepEqual(res.cards, [
    { front: 'What is, x?', back: 'Line 1\nLine 2' },
    { front: 'Capital of France', back: 'Paris' },
  ]);

  const tsv = '#html:false\r\n#deck:MyDeck\r\n#notetype:Basic\r\nTerm A\tDefinition A\ttagA\r\n#include\tC preprocessor directive\tc\r\n';
  assert.deepEqual(parseFlashcardCsv(tsv).cards, [
    { front: 'Term A', back: 'Definition A' },
    { front: '#include', back: 'C preprocessor directive' },
  ]);

  const semi = 'Front;Back\nQ1;A1\nQ2;A2';
  assert.deepEqual(parseFlashcardCsv(semi).cards, [
    { front: 'Q1', back: 'A1' },
    { front: 'Q2', back: 'A2' },
  ]);
});

test('parseFlashcardCsv rejects unterminated quotes instead of silently merging rows', () => {
  const broken = '"Unclosed front,back\nNext,Row';
  const res = parseFlashcardCsv(broken);
  assert.ok(res.error);
  assert.equal(res.cards.length, 0);
});
