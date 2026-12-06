import React, { useEffect, useState } from 'react';
import { CheckIcon } from './icons/CheckIcon';
import { LockClosedIcon } from './icons/LockClosedIcon';
import { Ring } from './Ring';
import * as db from '../services/db';

interface Props { onNavigate: (view: 'LOGIN' | 'REGISTER') => void }

type PreviewTab = 'podcast' | 'course' | 'interview' | 'mastery';

const PREVIEW_TABS: { id: PreviewTab; label: string }[] = [
  { id: 'podcast', label: 'Podcast' },
  { id: 'course', label: 'Course' },
  { id: 'interview', label: 'Interview' },
  { id: 'mastery', label: 'Mastery' },
];

const MINI_HEATMAP = [
  0, 1, 2, 0, 1, 3, 2, 1, 2, 4, 3, 1,
  1, 0, 2, 3, 2, 1, 0, 2, 3, 4, 2, 3,
  2, 3, 1, 2, 4, 3, 2, 1, 3, 2, 4, 4,
];

const HEAT_TONE = [
  'bg-brand-text/[.06]',
  'bg-brand-gold/25',
  'bg-brand-gold/45',
  'bg-brand-gold/70',
  'bg-brand-gold',
];

const panelCls = (active: boolean) =>
  `absolute inset-0 flex flex-col justify-between p-5 sm:p-6 transition-all duration-300 ease-out ${
    active ? 'opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-2'
  }`;

const LiveHeroPreview: React.FC = () => {
  const [tab, setTab] = useState<PreviewTab>('podcast');
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    if (pinned) return;
    const id = window.setInterval(() => {
      setTab(cur => {
        const idx = PREVIEW_TABS.findIndex(t => t.id === cur);
        return PREVIEW_TABS[(idx + 1) % PREVIEW_TABS.length].id;
      });
    }, 6500);
    return () => window.clearInterval(id);
  }, [pinned]);

  const choose = (next: PreviewTab) => {
    setPinned(true);
    setTab(next);
  };

  return (
    <div className="card rise overflow-hidden border-brand-border/90 shadow-float" style={{ animationDelay: '.08s' }}>
      {/* Crisp Single-Row Segmented Control */}
      <div className="border-b border-brand-border bg-brand-surface-light/40 p-2.5">
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-brand-well/80 p-1" role="tablist" aria-label="Interactive feature preview">
          {PREVIEW_TABS.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => choose(t.id)}
              className={`rounded-md py-1.5 text-center text-xs font-medium transition-all duration-200 ${
                tab === t.id
                  ? 'bg-brand-gold text-brand-ink shadow-sm'
                  : 'text-brand-text-muted hover:text-brand-text'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Fixed-Height Cross-Fading Stage (zero layout jump) */}
      <div className="relative h-[375px] overflow-hidden">
        {/* 1. Podcast Studio */}
        <div className={panelCls(tab === 'podcast')} aria-hidden={tab !== 'podcast'}>
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">2-Host Podcast Studio · Debate</p>
                <p className="truncate font-display text-lg font-semibold">Stocks on Trial: Do They Build Wealth?</p>
              </div>
              <span className="flex-shrink-0 rounded-full border border-brand-border px-2.5 py-0.5 text-[11px] text-brand-text-muted">Puck &amp; Bella</span>
            </div>
            <div className="rounded-xl border border-brand-gold/45 bg-brand-gold/10 p-3.5 text-sm">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-gold-text">
                Puck (Host)
                <span className="inline-flex items-end gap-0.5" aria-hidden="true">
                  <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-current" />
                  <span className="h-3.5 w-0.5 animate-pulse rounded-full bg-current [animation-delay:120ms]" />
                  <span className="h-2 w-0.5 animate-pulse rounded-full bg-current [animation-delay:240ms]" />
                </span>
              </p>
              <p className="mt-1 leading-relaxed">“Devil’s advocate: if prices swing wildly on mood, why not stay in a savings account?”</p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-3.5 text-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-text-muted">Bella (Teacher)</p>
              <p className="mt-1 leading-relaxed">“Because inflation quietly erodes cash. Over decades, earnings growth and compounding do the heavy lifting.”</p>
            </div>
            <div className="ml-5 rounded-xl border border-brand-gold/30 bg-brand-gold/[.06] px-3.5 py-2 text-xs">
              <span className="font-semibold uppercase tracking-wide text-brand-gold-text">You called in: </span>
              <span className="text-brand-text">“How does the Rule of 72 work with dividends?”</span>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-brand-border/60 pt-3 text-xs text-brand-text-muted">
            <span>1.25× · Offline Kokoro voices</span>
            <span className="font-medium text-brand-gold-text">MP3 / WAV export</span>
          </div>
        </div>

        {/* 2. Course & Code */}
        <div className={panelCls(tab === 'course')} aria-hidden={tab !== 'course'}>
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Textbook PDF · 284 pages indexed</p>
                <p className="truncate font-display text-lg font-semibold">Distributed Systems &amp; Consensus</p>
              </div>
              <Ring percent={62} size={46} />
            </div>
            <ol className="space-y-2 text-sm">
              {[
                { title: 'Clocks & Lamport Timestamps', note: 'Passed 92% · Cited pp. 14–29', state: 'done' },
                { title: 'Raft Leader Election & Logs', note: 'Lesson 3 of 5 · Runnable Python lab', state: 'now' },
                { title: 'Byzantine Fault Tolerance', note: 'Opens after Module 2 exam', state: 'locked' },
              ].map(m => (
                <li key={m.title} className="flex items-center gap-3 rounded-lg border border-brand-border/70 bg-brand-text/[.02] px-3 py-2">
                  <span className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-full border ${m.state === 'done' ? 'border-brand-good bg-brand-good/15 text-brand-good' : m.state === 'now' ? 'border-brand-gold bg-brand-gold text-brand-ink' : 'border-brand-border text-brand-text-muted'}`}>
                    {m.state === 'done' ? <CheckIcon className="h-3.5 w-3.5" /> : m.state === 'locked' ? <LockClosedIcon className="h-3 w-3" /> : <span className="h-2 w-2 rounded-full bg-current" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-medium ${m.state === 'locked' ? 'text-brand-text-muted' : ''}`}>{m.title}</p>
                    <p className="truncate text-xs text-brand-text-muted">{m.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-lg border border-brand-border bg-brand-well p-3 font-mono text-xs">
            <div className="flex items-center justify-between text-[11px] text-brand-text-muted">
              <span>sandbox.py</span>
              <span className="text-brand-good">✓ Quorum reached (3/5)</span>
            </div>
            <p className="mt-1 truncate text-brand-text">quorum = (nodes // 2) + 1  # Raft safety (p. 48)</p>
          </div>
        </div>

        {/* 3. Mock Interview */}
        <div className={panelCls(tab === 'interview')} aria-hidden={tab !== 'interview'}>
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Socratic Mock Interview · Grill Me</p>
                <p className="truncate font-display text-lg font-semibold">Oral Defense &amp; Readiness Score</p>
              </div>
              <span className="flex-shrink-0 rounded-full bg-brand-good/15 px-2.5 py-0.5 text-xs font-semibold text-brand-good">88% Ready</span>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-3.5 text-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-text-muted">Interviewer</p>
              <p className="mt-1 leading-relaxed">“Your cache hit rate dropped to 20% under a spike. Why wouldn’t a write-through cache save you here?”</p>
            </div>
            <div className="ml-5 rounded-xl border border-brand-gold/40 bg-brand-gold/10 p-3.5 text-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-gold-text">You (Voice reply)</p>
              <p className="mt-1 leading-relaxed">“The bottleneck is read misses — a thundering herd hammering the DB. We need request coalescing or stale-while-revalidate.”</p>
            </div>
          </div>
          <div className="rounded-lg border border-brand-good/30 bg-brand-good/10 px-3.5 py-2.5 text-xs text-brand-text">
            <span className="font-semibold text-brand-good">Strong defense.</span> Next probe: what if the coalesced leader request times out?
          </div>
        </div>

        {/* 4. Mastery & Heatmap */}
        <div className={panelCls(tab === 'mastery')} aria-hidden={tab !== 'mastery'}>
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Memory Engine</p>
                <p className="truncate font-display text-lg font-semibold">Study Heatmap &amp; Knowledge Map</p>
              </div>
              <span className="flex-shrink-0 rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-xs font-semibold text-brand-gold-text">14-day streak</span>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-text/[.02] p-4">
              <div className="mb-2.5 flex items-center justify-between text-xs text-brand-text-muted">
                <span>Daily goal: 3 / 3 today</span>
                <span>42 active days</span>
              </div>
              <div className="grid grid-cols-12 gap-1.5">
                {MINI_HEATMAP.map((lvl, idx) => (
                  <span key={idx} className={`aspect-square rounded-sm ${HEAT_TONE[lvl]}`} />
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg border border-brand-good/30 bg-brand-good/10 p-2.5">
              <p className="text-base font-semibold text-brand-good">28</p>
              <p className="text-brand-text-muted">Strong</p>
            </div>
            <div className="rounded-lg border border-brand-gold/30 bg-brand-gold/10 p-2.5">
              <p className="text-base font-semibold text-brand-gold-text">6</p>
              <p className="text-brand-text-muted">Fading</p>
            </div>
            <div className="rounded-lg border border-brand-border bg-brand-text/[.03] p-2.5">
              <p className="text-base font-semibold">Anki CSV</p>
              <p className="text-brand-text-muted">1-click export</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// Real screenshots from the app (in Dark with Teal).
type Shot = { src: string; alt: string; phone?: boolean };
const SHOWCASE: { tag: string; title: string; text: string; shots: Shot[] }[] = [
  { tag: 'Hands-on Labs', title: 'Run Python & JavaScript right inside the lesson', text: 'Programming lessons come with sandboxed Python and JS you can edit and execute directly in the browser — zero installs, zero server risk.', shots: [{ src: 'lesson-code', alt: 'A lesson with a Python example and its output, run in the browser' }] },
  { tag: 'Active Reading', title: 'Highlights, margin notes & instant flashcards', text: 'Select any passage to highlight or annotate it, click any key concept to turn it into a spaced-repetition flashcard, and export your deck to Anki CSV anytime.', shots: [{ src: 'highlight-note', alt: 'A highlighted sentence in a lesson with a note attached' }] },
  { tag: 'Active Recall', title: 'Teach it back — typed or spoken aloud', text: 'Explain the core idea in your own words (or speak it with your mic) and get immediate coaching on what you nailed and what you missed.', shots: [{ src: 'teach-back', alt: 'A learner’s explanation with feedback on what was right and what was missing' }] },
  { tag: 'Spaced Repetition', title: 'Weak spots & unified daily review', text: 'Missed quiz questions and due flashcards interleave in one keyboard-driven queue so concepts come back right before you would forget them.', shots: [{ src: 'weak-spots', alt: 'The Weak spots page, listing topics with missed questions' }] },
  { tag: 'Mobile & Offline PWA', title: 'Install on your phone. Study offline.', text: 'Install as a native-feel PWA on iOS, Android, or desktop. Cached courses, lessons, flashcards, and local Kokoro audio keep working on flights and commutes.', shots: [{ src: 'phone-contents', alt: 'A lesson’s contents on a phone', phone: true }, { src: 'phone-listen', alt: 'A lesson being read aloud on a phone', phone: true }] },
];

const srcSet = (shot: Shot) => (shot.phone ? [480, 1170] : [720, 1440, 2880]).map((w, i, all) => `/landing/${shot.src}${i === all.length - 1 ? '' : `-${w}`}.webp ${w}w`).join(', ');
const Screenshot: React.FC<{ shot: Shot }> = ({ shot }) => (
  <img data-shot src={`/landing/${shot.src}.webp`} srcSet={srcSet(shot)} sizes={shot.phone ? '240px' : '(min-width: 1024px) 640px, calc(100vw - 32px)'} alt={shot.alt} loading="lazy" decoding="async"
    width={shot.phone ? 1170 : 2880} height={shot.phone ? 2532 : 1800}
    className={`h-auto min-w-0 border border-brand-border shadow-float ${shot.phone ? 'w-full max-w-[230px] rounded-[28px]' : 'w-full rounded-xl'}`} />
);

const BENTO = [
  ['2-Host Podcast Studio', 'Produce any module or full course into a 2-host conversation with live audio-reactive Studio Cams, clickable scrubber, live voice Call-In, 4 show formats (Deep Dive, Debate, Rapid Cram, ELI5), and MP3/WAV export.'],
  ['Real-World Roleplay & Socratic Tutor', 'Practice mock job interviews, live incident troubleshooting, client pitches, or custom scenarios with an executive 4-dimension rubric debrief — plus Socratic “Grill me” voice tutoring in 11 languages.'],
  ['3D Flashcards, 5-Min Sprint & Streak Freezes', 'Flip 3D flashcards with Cram mode and Anki CSV import/export, launch a curated 5-Minute Study Sprint anytime, and protect momentum with 2 weekly Streak Freezes.'],
  ['Projects, Portfolios & Printable Cheat Sheets', 'Ship rubric-graded module projects with interactive checklists, share a Verified Learner Portfolio, export Course Books or condensed Cheat Sheets (.md/PDF), and get AI Next Skill Paths when you finish.'],
  ['Knowledge Map, Analytics & AI Study Planner', 'Explore your fullscreen Knowledge Map with spotlight dimming, cross-course Bridges, and SVG export; track retention forecasts on a 52-week heatmap; and auto-rebalance deadlines with .ics calendar export.'],
  ['Teams, Classrooms & Self-Hosted', 'Run on Claude, OpenAI, Gemini, or 100% local Ollama in Docker (amd64/arm64). Includes Team Cohorts with Compliance CSV, White-Label Branding, Live Chat & DMs, OIDC/SSO, and offline PWA mode.'],
];

const STEPS = [
  ['01', 'Bring any topic or source', 'Type a subject, drop a textbook PDF or syllabus, paste notes, or link a YouTube video. Take a 5-question Test Out to skip what you already know.'],
  ['02', 'Learn actively, not passively', 'Run sandboxed Python/JS & Interactive Simulation Labs, listen to 2-host podcasts with live call-in, practice Real-World Roleplay scenarios, or run a 5-Minute Sprint.'],
  ['03', 'Prove & retain mastery', 'Ship rubric-graded projects, lock in concepts via 3D Flashcards & spaced review, publish a Verified Portfolio, and unlock AI-curated Next Skill Paths.'],
];

export const LandingPage: React.FC<Props> = ({ onNavigate }) => {
  const [branding, setBranding] = useState<db.BrandingConfig>({ appName: 'Learning with AI', logoUrl: '', tagline: '' });

  useEffect(() => {
    let live = true;
    db.getBranding().then(b => {
      if (!live) return;
      setBranding(b);
      if (b.appName) document.title = b.appName;
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  return (
    <div className="h-full overflow-y-auto scroll-smooth pt-16">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-brand-border">
        <div className="pointer-events-none absolute inset-x-0 -top-24 h-72 bg-gradient-to-b from-brand-gold/[.08] to-transparent" aria-hidden="true" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-8 lg:grid-cols-[1.05fr_.95fr] lg:py-20">
          <div className="rise">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface px-3 py-1 text-xs font-medium text-brand-text-muted">
              <span className="h-2 w-2 rounded-full bg-brand-gold" />
              {branding.tagline || 'Self-hosted · Local Ollama or Cloud AI · 100% Private'}
            </div>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Turn anything into a course you actually master.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-brand-text-muted sm:text-lg">
              Drop a topic, textbook PDF, syllabus, or YouTube link. Get structured modules with page citations, runnable Python &amp; JS, 2-host podcasts with live call-in, Socratic mock interviews, hands-on projects, and spaced review.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button onClick={() => onNavigate('REGISTER')} className="btn-primary px-7 py-3.5 text-base">Create your first course</button>
              <button onClick={() => onNavigate('LOGIN')} className="btn-quiet px-7 py-3.5 text-base">Sign in</button>
            </div>
            <p className="mt-6 text-xs text-brand-text-muted">
              Claude, OpenAI, Gemini &amp; Ollama · 13 Offline Kokoro Voices · PDF Page Citations · Offline PWA
            </p>
          </div>
          <LiveHeroPreview />
        </div>
      </section>

      {/* How it works */}
      <section className="border-b border-brand-border bg-brand-surface/40">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-8">
          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map(([num, title, desc]) => (
              <div key={num} className="card p-6">
                <span className="font-mono text-xs font-semibold text-brand-gold-text">{num}</span>
                <h2 className="mt-2 font-display text-xl font-semibold">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-brand-text-muted">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bento Feature Overview */}
      <section className="border-b border-brand-border">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold-text">Built for real retention</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Everything a serious learning studio needs</h2>
            <p className="mt-3 text-brand-text-muted">Not a chatbot wall of text. Every course is an interactive workspace designed to help you understand, build, and remember.</p>
          </div>
          <dl className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BENTO.map(([t, d]) => (
              <div key={t} className="card flex flex-col justify-between p-6 transition hover:border-brand-gold/50">
                <div>
                  <dt className="font-display text-lg font-semibold">{t}</dt>
                  <dd className="mt-2 text-sm leading-relaxed text-brand-text-muted">{d}</dd>
                </div>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Real App Screenshots */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-8" aria-labelledby="showcase">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold-text">Inside the app</p>
        <h2 id="showcase" className="mt-2 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">See it in action</h2>
        <div className="mt-12 space-y-16 lg:space-y-24">
          {SHOWCASE.map((f, i) => (
            <article key={f.title} className="grid items-center gap-8 lg:grid-cols-[.82fr_1.18fr] lg:gap-14">
              <div className={i % 2 ? 'lg:order-2' : ''}>
                <span className="inline-block rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-xs font-medium text-brand-gold-text">{f.tag}</span>
                <h3 className="mt-3 font-display text-2xl font-semibold tracking-tight sm:text-3xl">{f.title}</h3>
                <p className="mt-3 max-w-md leading-relaxed text-brand-text-muted">{f.text}</p>
              </div>
              <div className={`flex min-w-0 justify-center gap-4 ${i % 2 ? 'lg:order-1' : ''}`}>{f.shots.map(s => <Screenshot key={s.src} shot={s} />)}</div>
            </article>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-brand-border bg-brand-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-8 md:flex-row md:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">What do you want to master next?</h2>
            <p className="mt-1.5 text-brand-text-muted">Start from a topic, a textbook PDF, or a YouTube lecture — free to self-host and 100% yours.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button onClick={() => onNavigate('REGISTER')} className="btn-primary px-7 py-3.5 text-base">Create your first course</button>
            <button onClick={() => onNavigate('LOGIN')} className="btn-quiet px-6 py-3.5 text-base">Sign in</button>
          </div>
        </div>
      </section>

      <footer className="px-4 py-8 text-center text-sm text-brand-text-muted">
        {branding.appName || 'Learning with AI'} · Designed by William McFarland
      </footer>
    </div>
  );
};
