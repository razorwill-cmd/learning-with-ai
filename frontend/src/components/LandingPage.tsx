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
            <span className={`grid h-8 w-8 place-items-center rounded-full border-2 ${m.state === 'done' ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text' : m.state === 'now' ? 'border-brand-gold bg-brand-gold text-brand-ink' : 'border-brand-border text-brand-text-muted'}`}>
              {m.state === 'done' ? <CheckIcon className="h-4 w-4" /> : m.state === 'locked' ? <LockClosedIcon className="h-4 w-4" /> : <span className="h-2.5 w-2.5 rounded-full bg-current" />}
            </span>
            {i < PATH.length - 1 && <span className={`w-0.5 flex-1 ${m.state === 'done' ? 'bg-brand-gold/60' : 'bg-brand-border'}`} />}
          </div>
          <div className="pb-6"><p className={`font-semibold ${m.state === 'locked' ? 'text-brand-text-muted' : ''}`}>{m.title}</p><p className="text-sm text-brand-text-muted">{m.note}</p></div>
        </li>
      ))}
    </ol>
  </div>
);

// The app's best parts, each with a screenshot (the README's, in Dark with Teal) and two sentences.
type Shot = { src: string; alt: string; phone?: boolean };
const SHOWCASE: { title: string; text: string; shots: Shot[] }[] = [
  { title: 'Code that runs in your browser', text: 'Programming lessons come with Python and JavaScript you can run right on the page, with nothing to install. Change the code, run it again, and see what happens.', shots: [{ src: 'lesson-code', alt: 'A lesson with a Python example and its output, run in the browser' }] },
  { title: 'Highlights and notes', text: 'Select any sentence in a lesson to highlight it or write a note beside it. They stay where you put them, the next time you open the lesson too.', shots: [{ src: 'highlight-note', alt: 'A highlighted sentence in a lesson with a note attached' }] },
  { title: 'Teach it back', text: 'Explain an idea in your own words, and get told what you got right and what you missed. If you can teach it, you’ve learned it.', shots: [{ src: 'teach-back', alt: 'A learner’s explanation with feedback on what was right and what was missing' }] },
  { title: 'Listen to any lesson', text: 'Have a lesson read aloud by your device’s own voice, free, heading by heading. Good for a walk, the kitchen, or tired eyes.', shots: [{ src: 'phone-listen', alt: 'A lesson being read aloud on a phone', phone: true }] },
  { title: 'Weak spots and spaced review', text: 'Questions you miss come back at growing intervals until they stick. Weak spots shows which topics need another look, and lets you practise just those.', shots: [{ src: 'weak-spots', alt: 'The Weak spots page, listing topics with missed questions' }] },
  { title: 'A route through every course', text: 'Each course is a map of modules, and each module ends with a quiz. Pass it and the next one opens, so you always know what comes next.', shots: [{ src: 'course-map', alt: 'A course map with finished, current and locked modules' }] },
  { title: 'On your phone, too', text: 'Lessons, quizzes and the course contents all fit a phone screen. Start on your laptop and finish on the bus.', shots: [{ src: 'phone-contents', alt: 'A lesson’s contents on a phone', phone: true }, { src: 'phone-quiz', alt: 'A quiz question on a phone', phone: true }] },
];

// Smaller copies for smaller screens: 720 and 1440 px wide for screens, 480 px for phones (the full size stays the fallback).
const srcSet = (shot: Shot) => (shot.phone ? [480, 1170] : [720, 1440, 2880]).map((w, i, all) => `/landing/${shot.src}${i === all.length - 1 ? '' : `-${w}`}.webp ${w}w`).join(', ');
const Screenshot: React.FC<{ shot: Shot }> = ({ shot }) => (
  <img data-shot src={`/landing/${shot.src}.webp`} srcSet={srcSet(shot)} sizes={shot.phone ? '240px' : '(min-width: 1024px) 640px, calc(100vw - 32px)'} alt={shot.alt} loading="lazy" decoding="async"
    width={shot.phone ? 1170 : 2880} height={shot.phone ? 2532 : 1800}
    className={`h-auto min-w-0 border border-brand-border shadow-float ${shot.phone ? 'w-full max-w-[240px] rounded-[28px]' : 'w-full rounded-xl'}`} />
);

const FEATURES = [
  ['A plan built for your topic', 'Type any subject. You get six to eight modules that go from first principles to advanced work.'],
  ['Lessons that explain, then check', 'Each lesson has clear sections, worked examples and short exercises with feedback on your answer.'],
  ['A tutor for that subject', 'Ask anything while you study. The tutor takes on the role of an expert in your plan.'],
  ['Study with other people', 'Invite someone to a plan, share it on the forum, or talk in live chat.'],
  ['Keep what you make', 'Export lessons as PDF or Markdown, earn a certificate, and back up everything to a file.'],
  ['Make it yours', 'Light, dark or mixed, with ten accent colors, saved to your account.'],
];

export const LandingPage: React.FC<Props> = ({ onNavigate }) => (
  <div className="h-full overflow-y-auto scroll-smooth pt-16">
    <section className="border-b border-brand-border">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-8 lg:grid-cols-[1.1fr_.9fr] lg:py-24">
        <div className="rise">
          <h1 className="text-5xl font-semibold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">Pick a subject. Climb it one lesson at a time.</h1>
          <p className="mt-6 max-w-xl text-lg text-brand-text-muted">Name anything you want to learn and get a full course: modules, lessons, exercises, quizzes and a tutor who knows the material.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button onClick={() => onNavigate('REGISTER')} className="btn-primary px-7 py-3.5 text-base">Create your first plan</button>
            <button onClick={() => onNavigate('LOGIN')} className="btn-quiet px-7 py-3.5 text-base">Sign in</button>
          </div>
        </div>
        <PlanPreview />
      </div>
    </section>
    <section className="mx-auto max-w-6xl px-4 py-20 sm:px-8" aria-labelledby="showcase">
      <h2 id="showcase" className="max-w-2xl text-4xl font-semibold tracking-tight">More than lessons on a page</h2>
      <p className="mt-3 max-w-2xl text-lg text-brand-text-muted">The parts people use most, as they look in the app.</p>
      <div className="mt-14 space-y-20 lg:space-y-28">
        {SHOWCASE.map((f, i) => (
          <article key={f.title} className="grid items-center gap-8 lg:grid-cols-[.8fr_1.2fr] lg:gap-14">
            <div className={i % 2 ? 'lg:order-2' : ''}>
              <h3 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{f.title}</h3>
              <p className="mt-3 max-w-md text-brand-text-muted">{f.text}</p>
            </div>
            <div className={`flex min-w-0 justify-center gap-4 ${i % 2 ? 'lg:order-1' : ''}`}>{f.shots.map(s => <Screenshot key={s.src} shot={s} />)}</div>
          </article>
        ))}
      </div>
    </section>
    <section className="border-t border-brand-border">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8">
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight">Everything a course needs, for any topic</h2>
        <dl className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([t, d]) => <div key={t} className="card p-6"><dt className="font-display text-xl font-semibold">{t}</dt><dd className="mt-2 text-brand-text-muted">{d}</dd></div>)}
        </dl>
      </div>
    </section>
    <section className="border-t border-brand-border bg-brand-surface">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-8 md:flex-row md:items-center">
        <h2 className="text-3xl font-semibold tracking-tight">What do you want to understand next?</h2>
        <button onClick={() => onNavigate('REGISTER')} className="btn-quiet px-7 py-3.5 text-base">Create your first plan</button>
      </div>
    </section>
    <footer className="px-4 py-8 text-center text-sm text-brand-text-muted">Designed by William McFarland</footer>
  </div>
);
