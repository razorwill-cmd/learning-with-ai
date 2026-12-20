import { OutlineEditor } from './OutlineEditor';
import { previewCourse, type Curriculum } from '../services/db';
import { messageOf } from '../lib/attempt';
import { LESSON_MINUTES } from '../lib/progress';
import { Dropdown } from './Dropdown';
import React, { useState } from 'react';
import * as v from 'valibot';
import { Form, setInput, useField, useForm } from '@formisch/react';
import { Checkbox } from '@/src/components/ui/checkbox';
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from '@/src/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/src/components/ui/radio-group';
import { TextAreaField, TextField } from './FormFields';
import { useSearchParams } from 'react-router-dom';
import { PlanPreferences } from '../types';
import { PageHeader } from './Page';
import { MaterialPicker } from './MaterialPicker';
import { useMaterial } from '../hooks/useMaterial';
import { COURSE_LANGUAGES } from '../services/db';
import { CheckIcon } from './icons/CheckIcon';
import { Button } from '@/src/components/ui/button';

type Option<T> = { value: T; label: string; hint: string };
const LEVELS: Option<PlanPreferences['level']>[] = [
  { value: 'new', label: 'New to it', hint: 'Start from the beginning' },
  { value: 'some', label: 'I know some basics', hint: 'A short recap, then build on it' },
  { value: 'experienced', label: 'Experienced', hint: 'Go straight to the harder parts' },
];
const DEPTHS: Option<PlanPreferences['depth']>[] = [
  { value: 'overview', label: 'Quick overview', hint: '3 to 4 modules' },
  { value: 'standard', label: 'Full course', hint: '6 to 8 modules' },
  { value: 'deep', label: 'In depth', hint: '9 to 12 modules' },
];
const TIMES: Option<PlanPreferences['minutes']>[] = [
  { value: 10, label: `${LESSON_MINUTES[10]} minutes`, hint: 'Shorter lessons' },
  { value: 20, label: `${LESSON_MINUTES[20]} minutes`, hint: 'In-depth lessons' },
  { value: 40, label: `${LESSON_MINUTES[40]} minutes`, hint: 'The most detailed lessons' },
];
const DEFAULTS: PlanPreferences = { level: 'new', depth: 'standard', minutes: 20, goal: '' };

const STEPS = [
  { title: 'Topic & source', subtitle: 'What you want to learn' },
  { title: 'Your level', subtitle: 'Starting point & goal' },
  { title: 'Course length', subtitle: 'Depth & lesson pace' },
  { title: 'Review & create', subtitle: 'Web sources & summary' },
] as const;

const KEY = 'planPreferences';
const remembered = (): PlanPreferences => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      level: LEVELS.some(o => o.value === p.level) ? p.level : DEFAULTS.level,
      depth: DEPTHS.some(o => o.value === p.depth) ? p.depth : DEFAULTS.depth,
      minutes: TIMES.some(o => o.value === p.minutes) ? p.minutes : DEFAULTS.minutes,
      goal: '',
    };
  } catch { return DEFAULTS; }
};

// A question with three answers, as shadcn choice cards: each answer is a Field inside its FieldLabel, picked with a RadioGroupItem.
const Choice = <T extends string | number>({ title, name, options, value, onChange }: { title: string; name: string; options: Option<T>[]; value: T; onChange: (v: T) => void }) => (
  <FieldSet>
    <FieldLegend className="text-lg">{title}</FieldLegend>
    <RadioGroup name={name} value={String(value)} onValueChange={picked => { const o = options.find(x => String(x.value) === picked); if (o) onChange(o.value); }} className="grid gap-3 sm:grid-cols-3">
      {options.map(o => (
        <FieldLabel key={o.value} htmlFor={`${name}-${o.value}`}>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldTitle className="text-base">{o.label}</FieldTitle>
              <FieldDescription>{o.hint}</FieldDescription>
            </FieldContent>
            <RadioGroupItem value={String(o.value)} id={`${name}-${o.value}`} />
          </Field>
        </FieldLabel>
      ))}
    </RadioGroup>
  </FieldSet>
);

// The typed parts of the course, checked by Valibot through Formisch before each step moves on.
const CourseText = v.object({
  topic: v.pipe(v.string(), v.trim(), v.nonEmpty('Name a topic to learn.'), v.maxLength(300, 'Keep the topic under 300 characters.')),
  goal: v.pipe(v.string(), v.trim(), v.maxLength(300, 'Keep the goal under 300 characters.')),
});

// showCosts: only the person who pays for the AI (an admin) is told about costs.
export const StartPlan: React.FC<{ onCreate: (topic: string, preferences: PlanPreferences, useSources: boolean, materialId?: string, outline?: Curriculum) => Promise<boolean> | void; onBack: () => void; showCosts: boolean }> = ({ onCreate, onBack, showCosts }) => {
  const [params] = useSearchParams();
  const asked = (params.get('topic') || '').trim().slice(0, 300);
  const form = useForm({ schema: CourseText, initialInput: { topic: asked, goal: '' } });
  const topicField = useField(form, { path: ['topic'] });
  const goalField = useField(form, { path: ['goal'] });
  const topic = topicField.input ?? '';
  const goal = goalField.input ?? '';
  const setTopic = (input: string) => setInput(form, { path: ['topic'], input });
  const [prefs, setPrefs] = useState<PlanPreferences>(remembered);
  const [language, setLanguage] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}')?.language;
      return typeof saved === 'string' && (COURSE_LANGUAGES as readonly string[]).includes(saved) ? saved : 'English';
    } catch {
      return 'English';
    }
  });
  const [sources, setSources] = useState(true);
  const [step, setStep] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const set = <K extends keyof PlanPreferences>(k: K) => (v: PlanPreferences[K]) => setPrefs(p => ({ ...p, [k]: v }));

  const [draft, setDraft] = useState<{ value: Curriculum; settings: string }>();
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState('');
  const goTo = (next: number) => {
    if (drafting || submitting) return;
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    if (clamped > 0 && !topic.trim()) return;
    setStep(clamped);
    setFurthest(f => Math.max(f, clamped));
  };

  const source = useMaterial(name => {
    if (!topic.trim()) {
      const cleaned = name.replace(/\.(pdf|docx|txt|md|markdown)$/i, '').replace(/[_-]+/g, ' ').trim();
      if (cleaned && cleaned.toLowerCase() !== 'pasted notes') setTopic(cleaned.slice(0, 300));
    }
  });
  const { material } = source;
  const unusable = material?.status === 'failed';

  const settings = JSON.stringify([topic.trim(), goal.trim(), prefs, language, material?.id]);
  const stale = !!draft && draft.settings !== settings;
  const invalidDraft = stale || !!draft && (!draft.value.title.trim() || draft.value.modules.some(m => !m.title.trim()));
  const coursePreferences = (text: string) => {
    const langNote = language !== 'English' ? `Write the entire course (modules, lessons, quizzes, flashcards, and projects) in ${language}.` : '';
    const maxGoal = langNote ? Math.max(0, 300 - langNote.length - 1) : 300;
    const trimmedGoal = text.slice(0, maxGoal).trim();
    const combinedGoal = [trimmedGoal, langNote].filter(Boolean).join(' ');
    return { ...prefs, goal: combinedGoal };
  };
  const preview = async () => {
    if (drafting || submitting) return;
    setDrafting(true);
    setDraftError('');
    try { setDraft({ value: await previewCourse(topic.trim(), coursePreferences(goal.trim()), material?.id), settings }); }
    catch (error) { setDraftError(messageOf(error, 'Could not preview this outline. Please try again.')); }
    finally { setDrafting(false); }
  };

  const submit = async (out: v.InferOutput<typeof CourseText>) => {
    if (step < STEPS.length - 1) { goTo(step + 1); return; }
    if (submitting || drafting || invalidDraft || source.reading || unusable) return;
    setSubmitting(true);
    try { localStorage.setItem(KEY, JSON.stringify({ ...prefs, goal: '', language })); } catch { /* private window */ }
    try {
      const ok = await onCreate(out.topic, coursePreferences(out.goal), sources, material?.id, draft?.value);
      if (ok === false) setSubmitting(false);
    } catch {
      setSubmitting(false);
    }
  };

  const levelLabel = LEVELS.find(o => o.value === prefs.level)?.label ?? prefs.level;
  const depthLabel = DEPTHS.find(o => o.value === prefs.depth)?.label ?? prefs.depth;
  const timeLabel = TIMES.find(o => o.value === prefs.minutes)?.label ?? `${prefs.minutes} minutes`;

  return (
    <div className="page">
      <PageHeader title="Set up your course" intro="Choose your topic, optional source material, and learning pace step by step." onBack={onBack} />

      {/* Visual step map */}
      <nav aria-label="Course setup steps" className="card mb-6 p-4 sm:p-5">
        <ol className="grid grid-cols-4 gap-2 sm:gap-4">
          {STEPS.map((s, i) => {
            const done = i < step;
            const current = i === step;
            const reachable = i === 0 || (topic.trim().length > 0 && (i <= furthest || i === step + 1));
            return (
              <li key={s.title} className="relative flex flex-col items-center text-center">
                {i > 0 && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-4 right-1/2 -z-0 hidden h-0.5 w-full sm:block ${i <= step ? 'bg-brand-gold' : 'bg-brand-border'}`}
                  />
                )}
                <button
                  type="button"
                  disabled={!reachable || drafting || submitting}
                  onClick={() => reachable && goTo(i)}
                  aria-current={current ? 'step' : undefined}
                  className={`relative z-10 flex flex-col items-center gap-1.5 rounded-lg px-2 py-1 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold-text ${reachable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
                >
                  <span className={`grid h-8 w-8 place-items-center rounded-full border text-sm font-semibold transition ${
                    done
                      ? 'border-brand-gold bg-brand-gold text-brand-bg'
                      : current
                        ? 'border-brand-gold bg-brand-gold/15 text-brand-text ring-4 ring-brand-gold/20'
                        : 'border-brand-border bg-brand-surface text-brand-text-muted'
                  }`}>
                    {done ? <CheckIcon className="h-4 w-4" /> : i + 1}
                  </span>
                  <span className={`text-xs font-medium sm:text-sm ${current ? 'text-brand-text' : 'text-brand-text-muted'}`}>
                    {s.title}
                  </span>
                  <span className="hidden text-xs text-brand-text-muted md:block">{s.subtitle}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <Form of={form} onSubmit={submit} className="card space-y-8 p-6 sm:p-8">
        {step === 0 && (
          <div className="space-y-8">
            <TextField field={topicField} id="plan-topic" label="What do you want to learn?" labelClassName="text-lg"
              hint="Type any subject, skill, or question — or upload material below and we’ll fill it in."
              maxLength={300} placeholder="e.g. Rust Programming, Sourdough Baking, Personal Finance" autoFocus className="h-10 text-base" />
            <div className="border-t border-brand-border pt-6">
              <p className="text-lg font-medium">Build it from your own material <span className="font-normal text-brand-text-muted">Optional</span></p>
              <p className="mt-0.5 text-sm text-brand-text-muted">Upload a PDF, Word doc, or Markdown file, paste notes, or import from a web article or YouTube link.</p>
              <MaterialPicker source={source} />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-8">
            <Choice title="How much do you know already?" name="level" options={LEVELS} value={prefs.level} onChange={set('level')} />
            <Field className="max-w-xs">
              <FieldLabel htmlFor="plan-lang" className="text-lg">Course language</FieldLabel>
              <Dropdown id="plan-lang" value={language} onChange={e => setLanguage(e.target.value)} className="field" aria-describedby="plan-lang-hint">
                {COURSE_LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
              </Dropdown>
              <FieldDescription id="plan-lang-hint">Generate all lessons, quizzes, and projects in your preferred language.</FieldDescription>
            </Field>
            <TextAreaField field={goalField} id="plan-goal" labelClassName="text-lg" rows={3} maxLength={300}
              label={<>What do you want to be able to do? <span className="font-normal text-muted-foreground">Optional</span></>}
              placeholder="e.g. Build my own CLI tool, pass an exam, or explain the concepts clearly" />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-8">
            <Choice title="How far do you want to go?" name="depth" options={DEPTHS} value={prefs.depth} onChange={set('depth')} />
            <Choice title="How long should a lesson take?" name="minutes" options={TIMES} value={prefs.minutes} onChange={set('minutes')} />
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <FieldLabel htmlFor="plan-sources">
              <Field orientation="horizontal">
                <Checkbox id="plan-sources" checked={sources} onCheckedChange={c => setSources(c === true)} />
                <FieldContent>
                  <FieldTitle className="text-base">Check lessons against the web</FieldTitle>
                  <FieldDescription>Lessons show their sources and stay current. Each one takes {showCosts ? 'longer and costs a few cents more' : 'a little longer'}.</FieldDescription>
                </FieldContent>
              </Field>
            </FieldLabel>

            <OutlineEditor draft={draft?.value} stale={stale} topic={topic} busy={drafting} error={draftError}
              disabled={submitting || source.reading || unusable} preview={() => void preview()}
              change={value => { setDraftError(''); setDraft(value ? { value, settings } : undefined); }} />
            <div className="rounded-xl border border-brand-border bg-brand-surface-light/40 p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-brand-text-muted">Course summary</h2>
              <dl className="mt-4 divide-y divide-brand-border text-sm">
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-brand-text-muted">Topic</dt>
                  <dd className="flex items-center gap-3 text-right font-medium">
                    <span className="break-words">{topic.trim()}</span>
                    <button type="button" onClick={() => goTo(0)} className="text-xs text-brand-gold-text hover:underline">Edit</button>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-brand-text-muted">Source material</dt>
                  <dd className="flex items-center gap-3 text-right font-medium">
                    <span>{source.sending?.name ?? (material ? material.name : 'None (AI-researched)')}{source.reading ? ' (still being read)' : unusable ? ' (could not be read)' : ''}</span>
                    <button type="button" onClick={() => goTo(0)} className="text-xs text-brand-gold-text hover:underline">Edit</button>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-brand-text-muted">Level</dt>
                  <dd className="flex items-center gap-3 text-right font-medium">
                    <span>{levelLabel}{goal.trim() ? ` · "${goal.trim()}"` : ''}</span>
                    <button type="button" onClick={() => goTo(1)} className="text-xs text-brand-gold-text hover:underline">Edit</button>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-brand-text-muted">Length & pace</dt>
                  <dd className="flex items-center gap-3 text-right font-medium">
                    <span>{depthLabel} · {timeLabel}</span>
                    <button type="button" onClick={() => goTo(2)} className="text-xs text-brand-gold-text hover:underline">Edit</button>
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-6">
          <div className="flex items-center gap-3">
            {step > 0 ? (
              <Button variant="outline" type="button" disabled={drafting || submitting} onClick={() => goTo(step - 1)}>← Back</Button>
            ) : (
              <Button variant="outline" type="button" onClick={onBack}>Cancel</Button>
            )}
            <span className="text-sm text-brand-text-muted">Step {step + 1} of {STEPS.length}</span>
          </div>
          {step < STEPS.length - 1 ? (
            <Button className="px-6 py-2.5" type="submit">Next →</Button>
          ) : (
            <Button className="px-8 py-3 text-base" type="submit" disabled={submitting || drafting || invalidDraft || source.reading || unusable}>{submitting ? 'Creating…' : source.reading ? 'Waiting for your file to be read' : unusable ? 'Your file could not be read' : 'Create my course'}</Button>
          )}
        </div>
      </Form>
    </div>
  );
};
