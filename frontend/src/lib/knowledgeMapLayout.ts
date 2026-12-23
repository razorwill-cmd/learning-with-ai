// Where everything on the knowledge map goes, in real pixels for the width it has. No DOM here, so it can be tested.
import type { GraphConcept, GraphCourse, GraphModule } from '../services/db';

export type Measure = (text: string, size: number, weight: number) => number;
interface Box { x: number; y: number; w: number; h: number }

export const PAD = 16;
const GAP = 16;

/** The text in at most `max` lines of at most `width`; what doesn't fit ends in "…". */
export const wrapText = (text: string, width: number, max: number, size: number, weight: number, measure: Measure): string[] => {
  const fits = (s: string) => measure(s, size, weight) <= width;
  const lines: string[] = [];
  let rest = text.replace(/\s+/g, ' ').trim();
  while (rest) {
    if (fits(rest)) { lines.push(rest); break; }
    const chars = [...rest];
    const last = lines.length === max - 1;
    let n = chars.length;
    while (n > 1 && !fits(chars.slice(0, n).join('') + (last ? '…' : ''))) n--;
    const cut = chars.slice(0, n).join('');
    // Break between words when there is a space; a long word or a language without spaces breaks anywhere.
    const space = chars[n] === ' ' ? cut.length : cut.lastIndexOf(' ');
    const line = (space > 0 && (!last || space > cut.length * 0.5) ? cut.slice(0, space) : cut).trimEnd();
    if (last) { lines.push(`${line}…`); break; }
    lines.push(line);
    rest = rest.slice(line.length).trimStart();
  }
  return lines;
};

export interface Dot { module: GraphModule; n: number; x: number; y: number }
export interface CourseCard extends Box { course: GraphCourse; title: string[]; barY: number; dots: Dot[]; foot: string; footY: number }

export const DOT_R = 11;
const DOT_STEP = 31;

const nextWords = (c: GraphCourse) => (!c.next ? (c.modules.length ? 'Finished' : 'No modules yet')
  : c.next.kind === 'quiz' ? `Next: quiz, ${c.next.title}` : `Next: ${c.next.title}`);

export const layoutCourses = (courses: GraphCourse[], width: number, measure: Measure, nameOf = (title: string) => title) => {
  const cols = Math.max(1, Math.min(3, Math.floor((width + GAP) / (270 + GAP))));
  const w = (width - GAP * (cols - 1)) / cols, inner = w - PAD * 2;
  const perRow = Math.max(1, Math.floor((inner - DOT_R * 2) / DOT_STEP) + 1);
  const cards: CourseCard[] = [];
  let y = 0;
  for (let i = 0; i < courses.length; i += cols) {
    const row = courses.slice(i, i + cols).map((course, k) => {
      const x = k * (w + GAP);
      const title = wrapText(nameOf(course.title), inner - 52, 2, 15, 600, measure); // 52: the percentage beside it
      const barY = y + PAD + title.length * 20 + 8;
      const dots = course.modules.map((module, m) => ({
        module, n: m + 1, x: x + PAD + DOT_R + (m % perRow) * DOT_STEP, y: barY + 28 + Math.floor(m / perRow) * DOT_STEP,
      }));
      const footY = (dots.length ? dots[dots.length - 1].y : barY) + 34;
      return { course, x, y, w, h: footY - y + PAD - 2, title, barY, dots, footY, foot: wrapText(nextWords(course), inner, 1, 12, 500, measure)[0] ?? '' };
    });
    const h = Math.max(...row.map(c => c.h));
    row.forEach(c => { c.footY += h - c.h; c.h = h; }); // "Next" lines up along a row
    cards.push(...row);
    y += h + GAP;
  }
  return { width, height: Math.max(0, y - GAP), cards };
};

export interface ConceptRow extends Box { concept: GraphConcept; lines: string[] }
export interface Caption { text: string; y: number; lessonId: string }
export interface ModuleBox extends Box {
  module: GraphModule; n: number; title: string[]; sub: string; subY: number;
  next: (Box & { lines: string[] }) | null; captions: Caption[]; rows: ConceptRow[]; note: string[]; noteY: number;
}

export const layoutModules = (course: GraphCourse, width: number, measure: Measure) => {
  const gapX = 36, gapY = 36;
  const cols = Math.max(1, Math.min(4, Math.floor((width + gapX) / (236 + gapX))));
  const w = (width - gapX * (cols - 1)) / cols, inner = w - PAD * 2;
  const boxes: ModuleBox[] = [];
  let top = 1;
  for (let i = 0; i < course.modules.length; i += cols) {
    const row = course.modules.slice(i, i + cols).map((module, k): ModuleBox => {
      const x = k * (w + gapX), n = i + k + 1;
      const title = wrapText(module.title, inner - 32, 3, 14, 600, measure); // 32: the number beside it
      const subY = top + PAD + title.length * 18 + 14;
      let y = subY + 12;
      let next: ModuleBox['next'] = null;
      if (course.next?.moduleId === module.id) {
        const words = course.next.kind === 'quiz' ? 'Next: take the quiz' : course.next.kind === 'module' ? 'Next: open this module' : `Next: ${course.next.title}`;
        const lines = wrapText(words, inner - 20, 2, 12, 600, measure);
        next = { x: x + PAD, y, w: inner, h: lines.length * 16 + 12, lines };
        y += next.h + 6;
      }
      const captions: Caption[] = [], rows: ConceptRow[] = [];
      let lesson = '';
      for (const concept of course.concepts.filter(c => c.moduleId === module.id)) {
        if (concept.lessonId !== lesson) {
          lesson = concept.lessonId;
          y += 18;
          captions.push({ text: wrapText(concept.lessonTitle, inner, 1, 11, 500, measure)[0] ?? '', y, lessonId: lesson });
          y += 6;
        }
        const lines = wrapText(concept.label, inner - 50, 2, 12.5, 500, measure); // 50: the dot, and how many links
        const h = lines.length * 16 + 15;
        rows.push({ concept, lines, x: x + PAD - 6, y, w: inner + 12, h });
        y += h;
      }
      const assessment = next && course.next?.kind === 'quiz' && !module.lessonsTotal;
      const note = rows.length || assessment || module.passed ? [] : wrapText(module.open ? (module.lessonsTotal ? 'Its ideas are listed in earlier modules.' : 'Its lessons are written when you open it.') : `Opens when you pass Module ${n - 1}'s quiz.`, inner, 3, 12, 400, measure);
      const noteY = y + 16;
      if (note.length) y = noteY + (note.length - 1) * 16;
      const sub = module.lessonsTotal ? `${module.lessonsDone} of ${module.lessonsTotal} ${module.lessonsTotal === 1 ? 'lesson' : 'lessons'}${module.passed ? ' · quiz passed' : ''}` : module.passed ? 'Quiz passed' : !module.open ? 'Not open yet' : assessment ? 'Assessment' : 'Ready to open';
      return { module, n, x, y: top, w, h: y - top + PAD, title, sub, subY, next, captions, rows, note, noteY };
    });
    top += Math.max(...row.map(b => b.h)) + gapY;
    boxes.push(...row);
  }
  // An arrow from each module to the one after it.
  const arrows = boxes.slice(1).map((b, i) => {
    const a = boxes[i];
    if (b.y === a.y) return `M ${a.x + a.w + 4} ${a.y + 28} H ${b.x - 6}`;
    const ax = a.x + a.w / 2, bx = b.x + b.w / 2, mid = b.y - gapY / 2;
    return ax === bx ? `M ${ax} ${a.y + a.h + 4} V ${b.y - 6}` : `M ${ax} ${a.y + a.h + 4} V ${mid} H ${bx} V ${b.y - 6}`;
  });
  return { width, height: Math.max(0, top - gapY + 1), boxes, arrows };
};
