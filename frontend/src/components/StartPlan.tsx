import { LESSON_MINUTES } from '../lib/progress';
import React, { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { PlanPreferences } from '../types';
import { paths } from '../lib/paths';
import { PageHeader } from './Page';
import { MaterialPicker } from './MaterialPicker';
import { MaterialInfo } from '../services/db';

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

const Choice = <T extends string | number>({ title, name, options, value, onChange }: { title: string; name: string; options: Option<T>[]; value: T; onChange: (v: T) => void }) => (
  <fieldset>
    <legend className="text-lg font-medium">{title}</legend>
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      {options.map(o => (
        <label key={o.value} className={`cursor-pointer rounded-lg border p-4 transition focus-within:ring-2 focus-within:ring-brand-gold-text ${value === o.value ? 'border-brand-gold-text bg-brand-gold/10' : 'border-brand-border bg-brand-text/[.03] hover:bg-brand-text/[.06]'}`}>
          <input type="radio" className="sr-only" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span className="block font-medium">{o.label}</span><span className="mt-0.5 block text-sm text-brand-text-muted">{o.hint}</span>
        </label>
      ))}
    </div>
  </fieldset>
);

// showCosts: only the person who pays for the AI (an admin) is told about costs.
export const StartPlan: React.FC<{ onCreate: (topic: string, preferences: PlanPreferences, useSources: boolean, materialId?: string) => void; onBack: () => void; showCosts: boolean }> = ({ onCreate, onBack, showCosts }) => {
  const [params] = useSearchParams();
  const asked = (params.get('topic') || '').trim().slice(0, 300);
  const [topic, setTopic] = useState(asked);
  const [prefs, setPrefs] = useState<PlanPreferences>(remembered);
  const [sources, setSources] = useState(true);
  const [material, setMaterial] = useState<MaterialInfo | null>(null);
  const set = <K extends keyof PlanPreferences>(k: K) => (v: PlanPreferences[K]) => setPrefs(p => ({ ...p, [k]: v }));
  if (!asked) return <Navigate to={paths.home} replace />;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    try { localStorage.setItem(KEY, JSON.stringify({ ...prefs, goal: '' })); } catch { /* private window */ }
    onCreate(topic.trim(), { ...prefs, goal: prefs.goal.trim() }, sources, material?.id);
  };

  return (
    <div className="page">
      <PageHeader title="Set up your course" intro="Your answers shape every lesson, quiz and tutor reply." onBack={onBack} />
      <form onSubmit={submit} className="card space-y-8 p-6 sm:p-8">
        <div><label htmlFor="plan-topic" className="text-lg font-medium">Topic</label><input id="plan-topic" className="field mt-3" required maxLength={300} value={topic} onChange={e => setTopic(e.target.value)} /></div>
        <Choice title="How much do you know already?" name="level" options={LEVELS} value={prefs.level} onChange={set('level')} />
        <Choice title="How far do you want to go?" name="depth" options={DEPTHS} value={prefs.depth} onChange={set('depth')} />
        <Choice title="How long should a lesson take?" name="minutes" options={TIMES} value={prefs.minutes} onChange={set('minutes')} />
        <div><label htmlFor="plan-goal" className="text-lg font-medium">What do you want to be able to do? <span className="font-normal text-brand-text-muted">Optional</span></label><textarea id="plan-goal" className="field mt-3" rows={2} maxLength={300} value={prefs.goal} onChange={e => set('goal')(e.target.value)} placeholder="Build my own status bar for Hyprland" /></div>
        <div><p className="text-lg font-medium">Build it from your own material <span className="font-normal text-brand-text-muted">Optional</span></p><p className="mt-0.5 text-sm text-brand-text-muted">Class notes, a textbook chapter or any document. Lessons, quizzes and examples will follow it.</p><MaterialPicker value={material} onChange={setMaterial} /></div>
        <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--accent))]" checked={sources} onChange={e => setSources(e.target.checked)} /><span><span className="block text-lg font-medium">Check lessons against the web</span><span className="block text-sm text-brand-text-muted">Lessons show their sources and stay current. Each one takes {showCosts ? 'longer and costs a few cents more' : 'a little longer'}.</span></span></label>
        <button type="submit" disabled={!topic.trim()} className="btn-primary px-8 py-3.5 text-base">Create my course</button>
      </form>
    </div>
  );
};
