// Explainer scenes are data, never code: a list of timed steps the Rust renderer
// (explainer/) checks and draws. Stored in lesson_explainers.code as {"v":1,"steps":[...]}.
export type SceneStep = Record<string, string | number | boolean>;

export const MAX_STEPS = 80;

// The AI fills every field (zeros, "" and "default" when unused); keep only what each step uses.
const KIND_NUMBERS: Record<string, string[]> = {
  circle: ['x', 'y', 'r'],
  rect: ['x', 'y', 'w', 'h'],
  dot: ['x', 'y'],
  line: ['x', 'y', 'x2', 'y2'],
  arrow: ['x', 'y', 'x2', 'y2'],
  text: ['x', 'y', 'size'],
  axes: ['x', 'y', 'w', 'h', 'xmin', 'xmax', 'ymin', 'ymax'],
  graph: [],
};

// Control characters (line breaks, tabs) become single spaces: the renderer draws one line.
const oneLine = (text: string) =>
  Array.from(text, ch => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('').replace(/ {2,}/g, ' ').trim();

export const fromAi = (raw: unknown): SceneStep[] => {
  if (!Array.isArray(raw)) return [];
  const out: SceneStep[] = [];
  for (const s of raw) {
    if (out.length >= MAX_STEPS) break;
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const r = s as Record<string, unknown>;
    const n = (k: string) => (typeof r[k] === 'number' && Number.isFinite(r[k]) ? (r[k] as number) : null);
    const t = (k: string) => (typeof r[k] === 'string' ? (r[k] as string).slice(0, 200) : '');
    const at = n('at');
    const action = t('do');
    if (at === null || !action || !t('id')) continue;
    const step: SceneStep = { at, dur: n('dur') ?? 0.8, do: action, id: t('id') };
    const color = t('color');
    if (action === 'add') {
      const kind = t('kind');
      step.kind = kind;
      for (const k of KIND_NUMBERS[kind] ?? []) {
        const v = n(k) ?? 0;
        if (k === 'size' && v <= 0) continue; // 0 means "use the default size"
        step[k] = v;
      }
      if (kind === 'text') step.text = oneLine(t('text')).slice(0, 80);
      if (kind === 'graph') Object.assign(step, { on: t('on'), expr: t('expr') });
      if ((kind === 'circle' || kind === 'rect') && r.fill === true) step.fill = true;
      if (color && color !== 'default') step.color = color;
    } else if (action === 'move') {
      Object.assign(step, { x: n('x') ?? 0, y: n('y') ?? 0 });
    } else if (action === 'recolor') {
      step.color = color;
    }
    out.push(step);
  }
  return out;
};

export const toStored = (steps: SceneStep[]): string => JSON.stringify({ v: 1, steps });

// null means "not generated yet" (including old Manim Python rows), so it gets regenerated.
export const parseStored = (code: string): SceneStep[] | null => {
  try {
    const j = JSON.parse(code);
    return j?.v === 1 && Array.isArray(j.steps) && j.steps.length ? j.steps : null;
  } catch {
    return null;
  }
};

const NOUN: Record<string, string> = { axes: 'axes', graph: 'graph', text: 'text', circle: 'circle', rect: 'rectangle', dot: 'dot', line: 'line', arrow: 'arrow' };
const ADD: Record<string, (s: SceneStep) => string> = {
  axes: () => 'Draw axes',
  graph: s => `Plot y = ${s.expr ?? ''}`,
  text: s => `Write “${s.text ?? ''}”`,
  circle: () => 'Draw a circle',
  rect: () => 'Draw a rectangle',
  dot: () => 'Place a dot',
  line: () => 'Draw a line',
  arrow: () => 'Draw an arrow',
};
const VERB: Record<string, string> = { move: 'Move', fade_out: 'Fade out', recolor: 'Recolour', highlight: 'Highlight' };

const clock = (sec: unknown) => {
  const t = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

// One plain line per step, in time order, for the learner to read alongside the video.
export const outline = (steps: SceneStep[]): string[] => {
  const kinds = new Map<string, string>();
  return [...steps]
    .sort((a, b) => Number(a.at) - Number(b.at))
    .map(s => {
      const kind = String(s.kind ?? '');
      if (s.do === 'add') {
        kinds.set(String(s.id), kind);
        return `${clock(s.at)} ${(ADD[kind] ?? (() => `Add ${kind}`))(s)}`;
      }
      const noun = NOUN[kinds.get(String(s.id)) ?? ''] ?? String(s.id);
      return `${clock(s.at)} ${VERB[String(s.do)] ?? String(s.do)} the ${noun}`;
    });
};
