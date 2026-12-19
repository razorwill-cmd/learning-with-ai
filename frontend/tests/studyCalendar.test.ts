import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planWeeks, studyCalendar } from '../src/lib/studyCalendar.ts';

const entry = (o: object) => ({ kind: 'lesson' as const, id: 'l', title: 'Vowels', planId: 'p', moduleId: 'm', moduleTitle: 'Hangul', estimated: false, first: false, minutes: 60, spend: 60, before: 0, ...o });
const DAYS = [
  { day: '2026-12-17', minutes: 30, reviews: 6, entries: [entry({ spend: 30 })] }, // Thursday
  { day: '2026-12-20', minutes: 60, reviews: 0, entries: [entry({ spend: 30, before: 30 }), entry({ kind: 'quiz', minutes: 15, spend: 15 })] },
  { day: '2026-12-21', minutes: 60, reviews: 0, entries: [entry({ id: null, title: 'Lesson 1', moduleTitle: '두 번째 단원, 아주 긴 이름을 가진 단원이라서 한 줄에 다 들어가지 않습니다', estimated: true })] },
];

test('weeks start on Monday, and a lesson counts where it ends', () => {
  const w = planWeeks(DAYS);
  assert.deepEqual(w.map(x => [x.from, x.minutes]), [['2026-12-14', 77], ['2026-12-21', 60]]);
  assert.deepEqual(w[0].courses, [{ planId: 'p', lessons: 1, quizzes: 1, modules: ['Hangul'] }]);
});

test('the calendar has one event a day, named by its date, in lines that fit', () => {
  const ics = studyCalendar([...DAYS, { day: '2026-12-22', minutes: 60, reviews: 0, entries: [] }], () => 'Korean; for, beginners', new Date('2026-12-17T10:00:00.123Z'));
  assert.equal(ics.match(/BEGIN:VEVENT/g)!.length, 3);
  assert.deepEqual(ics.match(/UID:.*/g)!.map(x => x.trim()), ['UID:study-2026-12-17@learning-with-ai', 'UID:study-2026-12-20@learning-with-ai', 'UID:study-2026-12-21@learning-with-ai']);
  assert.match(ics, /DTSTAMP:20261217T100000Z\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221/);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  const whole = ics.replace(/\r\n /g, '');
  assert.match(whole, /SUMMARY:Study: reviews\\, 1 lesson\r\n/);
  assert.ok(whole.includes(String.raw`DESCRIPTION:Review 6 questions\nVowels (Korean\; for\, beginners)\, ~30 of 60 min`), whole);
  assert.match(whole, /한 줄에 다 들어가지 않습니다\\, lesson 1/);
});
