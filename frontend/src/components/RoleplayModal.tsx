import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { VoiceInputButton } from './VoiceInputButton';
import { XIcon } from './icons/XIcon';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Checkbox } from '@/src/components/ui/checkbox';
import { Progress } from '@/src/components/ui/progress';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';
import { Badge } from '@/src/components/ui/badge';

interface RoleplayModalProps {
  planId: string;
  planTitle: string;
  onClose: () => void;
}

interface ScenarioPreset {
  id: string;
  title: string;
  roleName: string;
  goal: string;
  desc: string;
  badge: string;
}

const PRESETS: ScenarioPreset[] = [
  {
    id: 'interview',
    title: 'Mock Job Interview',
    roleName: 'Senior Hiring Manager',
    goal: 'Answer probing technical & conceptual questions clearly and justify trade-offs.',
    desc: 'Realistic technical/domain interview with sharp follow-up questions.',
    badge: 'Career',
  },
  {
    id: 'incident',
    title: 'Live Troubleshooting & Crisis Call',
    roleName: 'Lead Engineer / Specialist',
    goal: 'Diagnose a realistic high-stakes failure step by step and propose a safe fix.',
    desc: 'Apply course principles under pressure to solve a live problem.',
    badge: 'Hands-On',
  },
  {
    id: 'pitch',
    title: 'Stakeholder Pitch & Objection Handling',
    roleName: 'Skeptical Executive Client',
    goal: 'Explain the approach clearly, handle tough pushback, and win buy-in.',
    desc: 'Practice communicating complex ideas to non-experts and skeptics.',
    badge: 'Communication',
  },
  {
    id: 'conversation',
    title: 'Real-World Practical Consultation',
    roleName: 'Peer Collaborator',
    goal: 'Advise a colleague applying these ideas to a real project.',
    desc: 'Judgment-free conversational practice applying concepts naturally.',
    badge: 'Practical',
  },
];

export const RoleplayModal: React.FC<RoleplayModalProps> = ({ planId, planTitle, onClose }) => {
  const [stage, setStage] = useState<'pick' | 'live' | 'debrief'>('pick');
  const [selected, setSelected] = useState<ScenarioPreset>(PRESETS[0]);
  const [customTitle, setCustomTitle] = useState('');
  const [customRole, setCustomRole] = useState('');
  const [useCustom, setUseCustom] = useState(false);

  const [turns, setTurns] = useState<db.RoleplayTurn[]>([]);
  const [coachHint, setCoachHint] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [grading, setGrading] = useState(false);
  const [debrief, setDebrief] = useState<db.RoleplayDebrief | null>(null);
  const [cardSaved, setCardSaved] = useState(false);
  const [error, setError] = useState('');

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, busy]);

  const activeScenario = useCustom
    ? {
        title: customTitle.trim() || 'Custom Real-World Scenario',
        roleName: customRole.trim() || 'Counterpart',
        goal: `Apply concepts from ${planTitle} effectively in this scenario.`,
      }
    : {
        title: selected.title,
        roleName: selected.roleName,
        goal: selected.goal,
      };

  const startScenario = async () => {
    setStage('live');
    setTurns([]);
    setCoachHint('');
    setShowHint(false);
    setDebrief(null);
    setCardSaved(false);
    setError('');
    setBusy(true);
    try {
      const res = await db.roleplayTurn(planId, {
        scenarioTitle: activeScenario.title,
        roleName: activeScenario.roleName,
        goal: activeScenario.goal,
        turns: [],
      });
      setTurns([{ role: 'assistant', text: res.reply }]);
      setCoachHint(res.coachHint);
    } catch (e: any) {
      setError(e?.message || 'Could not start roleplay.');
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy || grading) return;
    const nextTurns: db.RoleplayTurn[] = [...turns, { role: 'user', text }];
    setTurns(nextTurns);
    setInput('');
    setShowHint(false);
    setError('');
    setBusy(true);
    try {
      const res = await db.roleplayTurn(planId, {
        scenarioTitle: activeScenario.title,
        roleName: activeScenario.roleName,
        goal: activeScenario.goal,
        turns: nextTurns,
      });
      setTurns(prev => [...prev, { role: 'assistant', text: res.reply }]);
      setCoachHint(res.coachHint);
    } catch (err: any) {
      setError(err?.message || 'Could not get response.');
      setTurns(turns);
      setInput(text);
    } finally {
      setBusy(false);
    }
  };

  const requestDebrief = async () => {
    if (grading || busy) return;
    setGrading(true);
    setError('');
    try {
      const res = await db.roleplayDebrief(planId, {
        scenarioTitle: activeScenario.title,
        roleName: activeScenario.roleName,
        goal: activeScenario.goal,
        turns,
      });
      setDebrief(res);
      setStage('debrief');
      window.dispatchEvent(new Event('lwa:streak-changed'));
    } catch (e: any) {
      setError(e?.message || 'Could not grade simulation.');
    } finally {
      setGrading(false);
    }
  };

  const saveSuggestedCard = async () => {
    if (!debrief?.flashcardSuggestion || cardSaved) return;
    try {
      await db.addFlashcard({
        front: debrief.flashcardSuggestion.front,
        back: debrief.flashcardSuggestion.back,
        planId,
      });
      setCardSaved(true);
      notify('Added flashcard from your roleplay debrief.');
    } catch {
      notify('Could not save flashcard.');
    }
  };

  const userTurnsCount = turns.filter(t => t.role === 'user').length;

  return (
    <Modal label="Real-World Scenario Simulator" onClose={onClose} className="flex max-h-[90vh] max-w-3xl flex-col overflow-hidden" outside={false} escape={false}>
        {/* Header */}
        <header className="flex items-center justify-between gap-3 border-b border-brand-border/70 px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
              Real-World Roleplay Simulator
            </p>
            <h2 className="truncate text-lg font-semibold text-brand-text">
              {stage === 'pick' ? planTitle : activeScenario.title}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {stage === 'live' && (
              <Button className="px-3.5 py-1.5 text-xs"
                type="button"
                disabled={grading || busy || userTurnsCount < 1}
                onClick={requestDebrief}
              >
                {grading ? 'Scoring…' : 'End & Get Debrief'}
              </Button>
            )}
            <Button variant="ghost" size="icon" className="text-muted-foreground h-8 w-8" type="button" onClick={onClose} aria-label="Close simulator">
              <XIcon className="h-4 w-4" />
            </Button>
          </div>
        </header>

        {/* Stage 1: Scenario Picker */}
        {stage === 'pick' && (
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div>
              <h3 className="text-base font-semibold">Choose a real-world simulation</h3>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                Practice applying <strong>{planTitle}</strong> in a realistic, judgment-free conversation — with an executive rubric debrief at the end.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PRESETS.map(pr => {
                const active = !useCustom && selected.id === pr.id;
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => {
                      setUseCustom(false);
                      setSelected(pr);
                    }}
                    className={`rounded-xl border p-4 text-left transition ${
                      active
                        ? 'border-brand-gold bg-brand-gold/10 shadow-sm'
                        : 'border-brand-border bg-brand-well hover:border-brand-text/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-brand-text">{pr.title}</span>
                      <Badge variant="secondary" className="text-[10px]">{pr.badge}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-brand-text-muted">{pr.desc}</p>
                    <p className="mt-2 text-[11px] font-medium text-brand-gold-text">Counterpart: {pr.roleName}</p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-brand-text">
                <Checkbox
                  checked={useCustom}
                  onCheckedChange={(c) => setUseCustom((c === true))} />
                Or design a custom scenario
              </label>
              {useCustom && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input className="h-8 text-xs"
                    type="text"
                    value={customTitle}
                    onChange={e => setCustomTitle(e.target.value)}
                    placeholder="Scenario (e.g., Salary negotiation, System architecture review)"
                  />
                  <Input className="h-8 text-xs"
                    type="text"
                    value={customRole}
                    onChange={e => setCustomRole(e.target.value)}
                    placeholder="Counterpart role (e.g., VP of Engineering, Patient)"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <Button className="px-5 py-2.5 text-sm" type="button" onClick={startScenario}>
                Start simulation →
              </Button>
            </div>
          </div>
        )}

        {/* Stage 2: Live Conversation */}
        {stage === 'live' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/50 bg-brand-text/[.02] px-5 py-2 text-xs text-brand-text-muted">
              <span>
                Speaking with <strong className="text-brand-text">{activeScenario.roleName}</strong> · Turn {userTurnsCount + 1}
              </span>
              {coachHint && (
                <button
                  type="button"
                  onClick={() => setShowHint(h => !h)}
                  className="font-medium text-brand-gold-text hover:underline"
                >
                  {showHint ? 'Hide coach hint' : 'Need a hint?'}
                </button>
              )}
            </div>

            {showHint && coachHint && (
              <div className="border-b border-brand-gold/30 bg-brand-gold/10 px-5 py-2.5 text-xs text-brand-text">
                <strong className="text-brand-gold-text">Coach hint:</strong> {coachHint}
              </div>
            )}

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {turns.map((t, i) => (
                <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[82%] rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                      t.role === 'user'
                        ? 'border-brand-gold/40 bg-brand-gold/15 text-brand-text'
                        : 'border-brand-border bg-brand-well text-brand-text'
                    }`}
                  >
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-brand-text-muted">
                      {t.role === 'user' ? 'You' : activeScenario.roleName}
                    </p>
                    <p className="whitespace-pre-wrap">{t.text}</p>
                  </div>
                </div>
              ))}
              {busy && (
                <div className="flex items-center gap-2 text-xs text-brand-text-muted">
                  <LoadingSpinner />
                  <span>{activeScenario.roleName} is responding…</span>
                </div>
              )}
              {error && <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
              <div ref={endRef} />
            </div>

            <footer className="border-t border-brand-border/70 bg-brand-surface px-4 py-3">
              <form onSubmit={sendReply} className="flex items-end gap-2">
                <div className="flex min-w-0 flex-1 items-end gap-1.5 rounded-md border border-brand-border bg-brand-well px-2.5 py-1.5 focus-within:border-brand-gold-text focus-within:ring-2 focus-within:ring-brand-gold-text/25">
                  <VoiceInputButton
                    label="Speak your reply"
                    disabled={busy || grading}
                    onTranscript={spoken => setInput(prev => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))}
                  />
                  <textarea
                    rows={1}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendReply();
                      }
                    }}
                    placeholder={`Respond to ${activeScenario.roleName}… (Enter to send)`}
                    disabled={busy || grading}
                    className="max-h-28 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-sm text-brand-text placeholder:text-brand-text-muted focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || grading || !input.trim()}
                  className="send"
                  aria-label="Send response"
                >
                  <PaperPlaneIcon className="h-5 w-5" />
                </button>
              </form>
            </footer>
          </>
        )}

        {/* Stage 3: Executive Rubric Debrief */}
        {stage === 'debrief' && debrief && (
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-brand-gold/35 bg-brand-gold/[.07] p-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
                  Performance debrief
                </p>
                <h3 className="mt-0.5 text-xl font-semibold text-brand-text">{activeScenario.title}</h3>
                <p className="mt-1 text-sm text-brand-text-muted">{debrief.summary}</p>
              </div>
              <div className="text-right">
                <p className="text-4xl font-bold tabular-nums text-brand-gold-text">{debrief.overallScore}</p>
                <p className="text-xs text-brand-text-muted">out of 100</p>
              </div>
            </div>

            {/* 4-Dimension Rubric */}
            {debrief.rubric.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {debrief.rubric.map((r, i) => (
                  <div key={i} className="rounded-xl border border-brand-border bg-brand-well p-4">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-brand-text">{r.dimension}</span>
                      <span className="tabular-nums text-brand-gold-text">{r.score}/100</span>
                    </div>
                    <Progress value={r.score} className="mt-2 h-1.5" />
                    <p className="mt-2 text-xs text-brand-text-muted">{r.note}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Strengths & Improvements */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[.05] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">What you nailed</p>
                <ul className="mt-2 space-y-1.5 text-xs text-brand-text">
                  {debrief.strengths.map((s, i) => <li key={i}>• {s}</li>)}
                </ul>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[.05] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">Where to sharpen</p>
                <ul className="mt-2 space-y-1.5 text-xs text-brand-text">
                  {debrief.improvements.map((s, i) => <li key={i}>• {s}</li>)}
                </ul>
              </div>
            </div>

            {/* 1-Click Flashcard from Gap */}
            {debrief.flashcardSuggestion && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-surface-light/40 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
                    Recommended flashcard from your gap
                  </p>
                  <p className="mt-1 text-sm font-medium text-brand-text">{debrief.flashcardSuggestion.front}</p>
                  <p className="mt-0.5 text-xs text-brand-text-muted">{debrief.flashcardSuggestion.back}</p>
                </div>
                <Button variant={cardSaved ? 'outline' : 'default'} className={cardSaved ? 'text-xs text-emerald-400' : 'text-xs'}
                  type="button"
                  disabled={cardSaved}
                  onClick={saveSuggestedCard}
                >
                  {cardSaved ? 'Saved to Flashcards ✓' : '+ Add Flashcard'}
                </Button>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-brand-border/60 pt-3">
              <Button variant="outline" className="text-xs" type="button" onClick={() => setStage('pick')}>
                Try another scenario
              </Button>
              <Button className="text-xs" type="button" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>
  );
};
