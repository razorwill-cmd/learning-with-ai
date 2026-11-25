import React from 'react';
import { CheckIcon } from './icons/CheckIcon';
import { LockClosedIcon } from './icons/LockClosedIcon';
import { Ring } from './Ring';

interface Props { onNavigate: (view: 'LOGIN' | 'REGISTER') => void }

const PATH = [
  { title: 'How bread works', note: '7 lessons, quiz passed', state: 'done' },
  { title: 'Building a starter', note: 'Lesson 4 of 6', state: 'now' },
  { title: 'Shaping and proofing', note: 'Opens after the quiz', state: 'locked' },
  { title: 'Baking with steam', note: 'Opens after the quiz', state: 'locked' },
];

const PlanPreview: React.FC = () => (
  <div className="card rise p-6 sm:p-7" style={{ animationDelay: '.1s' }} aria-hidden="true">
    <div className="flex items-center justify-between gap-4">
      <div><p className="text-sm text-brand-text-muted">Example plan</p><p className="mt-1 font-display text-xl font-semibold">Sourdough, from flour to crust</p></div>
      <Ring percent={38} size={56} />
    </div>
    <ol className="mt-6">
      {PATH.map((m, i) => (
        <li key={m.title} className="flex gap-4">
          <div className="flex flex-col items-center">
            <span className={`grid h-8 w-8 place-items-center rounded-full border-2 ${m.state === 'done' ? 'border-brand-violet bg-brand-violet/15 text-brand-violet' : m.state === 'now' ? 'border-brand-gold bg-brand-gold text-brand-ink' : 'border-brand-border text-brand-text-muted'}`}>
              {m.state === 'done' ? <CheckIcon className="h-4 w-4" /> : m.state === 'locked' ? <LockClosedIcon className="h-4 w-4" /> : <span className="h-2.5 w-2.5 rounded-full bg-current" />}
            </span>
            {i < PATH.length - 1 && <span className={`w-0.5 flex-1 ${m.state === 'done' ? 'bg-brand-violet/60' : 'bg-brand-border'}`} />}
          </div>
          <div className="pb-6"><p className={`font-semibold ${m.state === 'locked' ? 'text-brand-text-muted' : ''}`}>{m.title}</p><p className="text-sm text-brand-text-muted">{m.note}</p></div>
        </li>
      ))}
    </ol>
  </div>
);

const FEATURES = [
  ['A plan built for your topic', 'Type any subject. You get six to eight modules that go from first principles to advanced work.'],
  ['Lessons that explain, then check', 'Each lesson has clear sections, worked examples and short exercises with feedback on your answer.'],
  ['A quiz before you move on', 'Ten questions close each module. Pass with 70% and the next one opens.'],
  ['A tutor for that subject', 'Ask anything while you study. The tutor takes on the role of an expert in your plan.'],
  ['Study with other people', 'Invite someone to a plan, share it on the forum, or talk in live chat.'],
  ['Keep what you make', 'Save notes, export lessons as PDF or Markdown, and back up everything to a file.'],
];

export const LandingPage: React.FC<Props> = ({ onNavigate }) => (
  <div className="h-full overflow-y-auto scroll-smooth pt-16">
    <section className="ruled border-b border-brand-border">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-8 lg:grid-cols-[1.1fr_.9fr] lg:py-24">
        <div className="rise">
          <h1 className="text-5xl font-medium leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">Pick a subject. Climb it one lesson at a time.</h1>
          <p className="mt-6 max-w-xl text-lg text-brand-text-muted">Name anything you want to learn and get a full course: modules, lessons, exercises, quizzes and a tutor who knows the material.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button onClick={() => onNavigate('REGISTER')} className="btn-primary px-7 py-3.5 text-base">Create your first plan</button>
            <button onClick={() => onNavigate('LOGIN')} className="btn-quiet px-7 py-3.5 text-base">Sign in</button>
          </div>
        </div>
        <PlanPreview />
      </div>
    </section>
    <section className="mx-auto max-w-6xl px-4 py-20 sm:px-8">
      <h2 className="max-w-2xl text-4xl font-semibold tracking-tight">Everything a course needs, for any topic</h2>
      <dl className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(([t, d]) => <div key={t} className="card p-6"><dt className="font-display text-xl font-semibold">{t}</dt><dd className="mt-2 text-brand-text-muted">{d}</dd></div>)}
      </dl>
    </section>
    <section className="border-t border-brand-border bg-brand-surface">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-8 md:flex-row md:items-center">
        <h2 className="text-3xl font-semibold tracking-tight">What do you want to understand next?</h2>
        <button onClick={() => onNavigate('REGISTER')} className="btn-primary px-7 py-3.5 text-base">Create account</button>
      </div>
    </section>
    <footer className="px-4 py-8 text-center text-sm text-brand-text-muted">Designed by William McFarland</footer>
  </div>
);
