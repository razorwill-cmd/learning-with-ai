import type { StudyDay, StudyEntry } from '../services/db';

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
export const reviewMinutes = (questions: number): number => Math.ceil(questions / 3); // as the server counts them
export const entryName = (e: StudyEntry): string =>
  (e.kind === 'quiz' ? `Quiz: ${e.title}` : e.id ? e.title : `${e.moduleTitle}, ${e.title.toLowerCase()}`);
export const entryTime = (e: StudyEntry): string => (e.spend === e.minutes ? `~${e.minutes} min` : `~${e.spend} of ${e.minutes} min`);

export interface PlanWeek { from: string; minutes: number; courses: { planId: string; lessons: number; quizzes: number; modules: string[] }[] }

// The plan by calendar week, from Monday. A lesson counts in the week it is finished.
export const planWeeks = (days: StudyDay[]): PlanWeek[] => {
  const weeks: PlanWeek[] = [];
  for (const d of days) {
    if (!d.entries.length && !d.reviews) continue;
    const from = addDays(d.day, -((new Date(`${d.day}T00:00:00Z`).getUTCDay() + 6) % 7));
    let week = weeks[weeks.length - 1];
    if (week?.from !== from) { week = { from, minutes: 0, courses: [] }; weeks.push(week); }
    week.minutes += reviewMinutes(d.reviews);
    for (const e of d.entries) {
      week.minutes += e.spend;
      let c = week.courses.find(x => x.planId === e.planId);
      if (!c) { c = { planId: e.planId, lessons: 0, quizzes: 0, modules: [] }; week.courses.push(c); }
      if (e.before + e.spend === e.minutes) c[e.kind === 'quiz' ? 'quizzes' : 'lessons']++;
      if (!c.modules.includes(e.moduleTitle)) c.modules.push(e.moduleTitle);
    }
  }
  return weeks;
};

const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
// Lines hold at most 75 bytes; the rest goes on the next line, after a space. Never in the middle of a character.
const fold = (line: string): string => {
  const size = new TextEncoder();
  const out: string[] = [];
  let part = '', bytes = 0;
  for (const ch of line) {
    const n = size.encode(ch).length;
    if (bytes + n > 74) { out.push(part); part = ''; bytes = 0; }
    part += ch;
    bytes += n;
  }
  return [...out, part].join('\r\n ');
};

// One all-day event for each study day. Its UID is its date, so importing a newer plan updates it.
export const studyCalendar = (days: StudyDay[], courseName: (planId: string) => string, now: Date): string => {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const events = days.filter(d => d.entries.length || d.reviews).flatMap(d => {
    const lessons = d.entries.filter(e => e.kind === 'lesson').length, quizzes = d.entries.length - lessons;
    const parts = [
      d.reviews && 'reviews',
      lessons && `${lessons} lesson${lessons === 1 ? '' : 's'}`,
      quizzes && `${quizzes} quiz${quizzes === 1 ? '' : 'zes'}`,
    ].filter(Boolean);
    const text = [
      ...(d.reviews ? [`Review ${d.reviews} question${d.reviews === 1 ? '' : 's'}`] : []),
      ...d.entries.map(e => `${entryName(e)} (${courseName(e.planId)}), ${entryTime(e)}`),
    ].join('\n');
    return [
      'BEGIN:VEVENT',
      `UID:study-${d.day}@learning-with-ai`,
      `DTSTAMP:${stamp}`,
      `SEQUENCE:${Math.floor(now.getTime() / 60_000)}`,
      `DTSTART;VALUE=DATE:${d.day.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${addDays(d.day, 1).replace(/-/g, '')}`,
      `SUMMARY:${escape(`Study: ${parts.join(', ')}`)}`,
      `DESCRIPTION:${escape(text)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Learning With AI//Study Planner//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
};
