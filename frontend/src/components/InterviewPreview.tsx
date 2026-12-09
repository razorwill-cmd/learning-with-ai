import React, { useEffect, useMemo, useRef } from 'react';
import { createChat } from '@shadcn/helpers/tanstack-ai';
import { useChat, type UIMessage } from '@tanstack/ai-react';
import { Badge } from '@/src/components/ui/badge';

// The landing page's Interview preview, played as a live chat. TanStack AI's useChat runs over the scripted transport
// from shadcn's helpers (@shadcn/helpers/tanstack-ai), so the interviewer "thinks", then streams the verdict word by
// word, with no model, key or network behind it.
const script = () => createChat()
  .assistant('Your cache hit rate dropped to 20% under a spike. Why wouldn’t a write-through cache save you here?')
  .user('The bottleneck is read misses — a thundering herd hammering the DB. We need request coalescing or stale-while-revalidate.')
  .sleep(900)
  .assistant('Strong defense. Next probe: what if the coalesced leader request times out?');

const textOf = (m: UIMessage | undefined) => (m?.parts ?? []).map(p => (p.type === 'text' ? p.content : '')).join('');
const enter = 'animate-in fade-in-0 slide-in-from-bottom-1 duration-300';

export const InterviewPreview: React.FC<{ playing: boolean }> = ({ playing }) => {
  const chat = useMemo(script, []);
  const start = useMemo(() => chat.get(1), [chat]); // the interviewer's opening question
  const connection = useMemo(() => chat.transport({ delayMs: 45 }), [chat]);
  const live = useChat({ initialMessages: start, connection });
  const api = useRef(live);
  api.current = live;

  // Each time the tab comes up: back to the question, the learner answers after a beat, the verdict streams in.
  useEffect(() => {
    if (!playing) return;
    const { setMessages, append, stop } = api.current;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setMessages(chat.get()); return; }
    setMessages(chat.get(1));
    const timer = window.setTimeout(() => { const reply = chat.next(chat.get(1)); if (reply) void append(reply); }, 1100);
    return () => { window.clearTimeout(timer); stop(); };
  }, [playing, chat]);

  const [question, reply, verdictMessage] = live.messages;
  const verdict = textOf(verdictMessage);
  const cut = verdict.indexOf('. ');

  return (
    <>
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">Socratic Mock Interview · Grill Me</p>
            <p className="truncate font-display text-lg font-semibold">Oral Defense &amp; Readiness Score</p>
          </div>
          <Badge variant="secondary" className="bg-brand-good/15 px-2.5 text-xs font-semibold text-brand-good">88% Ready</Badge>
        </div>
        {question && (
          <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-3.5 text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-text-muted">Interviewer</p>
            <p className="mt-1 leading-relaxed">“{textOf(question)}”</p>
          </div>
        )}
        {reply && (
          <div className={`ml-5 rounded-xl border border-brand-gold/40 bg-brand-gold/10 p-3.5 text-sm ${enter}`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-gold-text">You (Voice reply)</p>
            <p className="mt-1 leading-relaxed">“{textOf(reply)}”</p>
          </div>
        )}
      </div>
      {verdict ? (
        <div className="rounded-lg border border-brand-good/30 bg-brand-good/10 px-3.5 py-2.5 text-xs text-brand-text">
          <span className="font-semibold text-brand-good">{cut > 0 ? verdict.slice(0, cut + 1) : verdict}</span>{cut > 0 ? verdict.slice(cut + 1) : ''}
        </div>
      ) : reply ? (
        <div className={`rounded-lg border border-brand-border px-3.5 py-2.5 text-xs ${enter}`}>
          <span className="shimmer">Interviewer is weighing your answer…</span>
        </div>
      ) : <div aria-hidden="true" />}
    </>
  );
};
