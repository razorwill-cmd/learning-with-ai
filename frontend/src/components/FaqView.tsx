import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft, ArrowUpRight, BookOpen, CircleHelp, ClipboardList, Headphones, Layers,
  LifeBuoy, Link2, Monitor, Rocket, Search, Settings, Share2, X, type LucideIcon,
} from 'lucide-react';
import { parseFaq, searchFaq, type FaqItem } from '../lib/faq';
import { renderMarkdown } from '../lib/markdown';
import { paths } from '../lib/paths';
import { notify } from './Toast';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dropdown } from './Dropdown';

const icons: Record<string, LucideIcon> = {
  'Getting started': Rocket, 'Lessons & practice': BookOpen, 'SCORM courses': ClipboardList,
  'Podcasts & audio': Headphones, 'Sharing & records': Share2, 'App & account': Monitor, Administration: Settings,
};

// Only link to known local destinations, even when an older server supplies the post.
const destinations = new Map<string, [string, string]>([
  ['start', ['Set up a course', paths.start()]], ['home', ['Go to Home', paths.home]],
  ['tutor', ['Ask the tutor', paths.tutor]], ['review', ['Open Review', paths.review]],
  ['knowledgeMap', ['Open Knowledge Map', paths.knowledgeMap]], ['notes', ['Open Notes', paths.notes]],
  ['projects', ['Open Projects', paths.projects]], ['scormCourses', ['Open SCORM Courses', paths.scormCourses]],
  ['podcasts', ['Open Podcasts', paths.podcasts]], ['profile', ['Open Profile', paths.profile]],
  ['invitations', ['View invitations', paths.invitations]], ['settings', ['Open Settings', paths.settings]],
  ['reminders', ['Set reminders', paths.settings + '#reminders']], ['helpDesk', ['Open Help desk', paths.helpDesk]],
  ['admin', ['Open Admin', paths.admin]],
]);

function CopyLink({ id }: { id?: string }) {
  const [manual, setManual] = useState('');
  const copy = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    url.hash = id || '';
    try {
      await navigator.clipboard.writeText(url.href);
      setManual('');
      notify(id ? 'Answer link copied.' : 'FAQ link copied.');
    } catch {
      setManual(url.href);
    }
  };
  return (
    <div className="min-w-0">
      <Button type="button" variant={id ? 'ghost' : 'outline'} size="sm" onClick={copy}>
        <Link2 aria-hidden="true" />{id ? 'Copy answer link' : 'Copy FAQ link'}
      </Button>
      {manual && <Input aria-label="Link to copy" readOnly autoFocus className="mt-1" value={manual} onFocus={e => e.target.select()} />}
    </div>
  );
}

function Answer({ item, isAdmin }: { item: FaqItem; isAdmin: boolean }) {
  const action = item.target === 'admin' && !isAdmin ? undefined : destinations.get(item.target || '');
  return (
    <>
      <div className="prose max-w-none text-sm leading-relaxed text-brand-text-muted [overflow-wrap:anywhere]"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(item.answer) }} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {action && <Button asChild variant="outline" size="sm">
          <Link to={action[1]}>{action[0]}<ArrowUpRight aria-hidden="true" /></Link>
        </Button>}
        <CopyLink id={item.id} />
      </div>
    </>
  );
}

type FaqProps = { content: string; isAdmin: boolean; onBack: () => void };

export function FaqView(props: FaqProps) {
  const { hash } = useLocation();
  return <FaqBrowser key={hash} {...props} linkedId={hash.slice(1)} />;
}

function FaqBrowser({ content, isAdmin, onBack, linkedId }: FaqProps & { linkedId: string }) {
  const items = useMemo(() => parseFaq(content), [content]);
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('');
  const [expanded, setExpanded] = useState<string[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const linked = items.find(item => item.id === linkedId);
  const matches = useMemo(() => searchFaq(items, query), [items, query]);
  const categories = [...new Set(items.map(item => item.category))];
  const visible = topic ? matches.filter(item => item.category === topic) : matches;
  const filtered = Boolean(query.trim() || topic);
  const first = !filtered && linked ? linked : visible[0];
  const open = expanded ?? (first ? [first.id] : []);
  const allOpen = visible.length > 0 && visible.every(item => open.includes(item.id));
  const topics = ['', ...categories].map(name => ({
    name, label: name || 'All topics', count: name ? matches.filter(item => item.category === name).length : matches.length,
  }));
  const changeTopic = (name: string) => {
    page.current?.scrollTo({ top: 0 });
    setTopic(name);
    setExpanded(null);
  };
  const clear = () => {
    setQuery('');
    changeTopic('');
    input.current?.focus();
  };

  useEffect(() => {
    if (!linked) return;
    const button = page.current?.querySelector<HTMLButtonElement>(`[data-faq-id="${linked.id}"]`);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'center' });
  }, [linked]);

  return (
    <div ref={page} className="page">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="card bg-gradient-to-br from-primary/10 via-transparent to-transparent p-4 sm:px-7 sm:py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" className="-ml-3 text-brand-text-muted" size="sm" onClick={onBack}><ArrowLeft />Forum</Button>
            <CopyLink />
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Frequently asked questions</h1>
          <div className="relative mt-4">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-3.5 size-5 text-brand-text-muted" />
            <Input ref={input} type="search" aria-label="Search frequently asked questions" placeholder="Search questions and answers"
              className="h-12 rounded-lg pl-11 pr-10 md:text-base [&::-webkit-search-cancel-button]:hidden"
              value={query} onChange={e => { setQuery(e.target.value); setExpanded(null); }} />
            {query && <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear search" className="absolute right-2 top-2"
              onClick={() => { setQuery(''); setExpanded(null); input.current?.focus(); }}><X /></Button>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-brand-text-muted">
            <span>Try</span>
            {['Upload a PDF', 'Install app', 'SCORM progress'].map(term => (
              <Button key={term} variant="outline" size="xs" className="rounded-full" onClick={() => {
                setQuery(term); changeTopic(''); input.current?.focus();
              }}>{term}</Button>
            ))}
          </div>
        </header>

        <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-6">
          <aside className="min-w-0 lg:sticky lg:top-4">
            <div className="lg:hidden">
              <Dropdown className="w-full" aria-label="Browse FAQ topics" value={topic} onChange={e => changeTopic(e.target.value)}>
                {topics.map(t => <option key={t.name} value={t.name}>{t.label} ({t.count})</option>)}
              </Dropdown>
            </div>
            <nav aria-label="FAQ topics" className="card hidden space-y-1 p-2 lg:block">
              {topics.map(t => {
                const Icon = t.name ? Object.prototype.hasOwnProperty.call(icons, t.name) ? icons[t.name] : CircleHelp : Layers;
                return (
                  <button key={t.name} type="button" aria-pressed={topic === t.name} onClick={() => changeTopic(t.name)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm text-brand-text-muted hover:bg-brand-surface-light aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-brand-gold-text">
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    <span className="flex-1 [overflow-wrap:anywhere]">{t.label}</span>
                    <span className="text-xs tabular-nums">{t.count}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          <section aria-label="FAQ answers" className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm text-brand-text-muted">
                {filtered ? `${visible.length} of ` : ''}{items.length} {items.length === 1 ? 'question' : 'questions'}
              </p>
              <div className="flex items-center gap-1">
                {filtered && <Button size="sm" variant="ghost" onClick={clear}>Clear filters</Button>}
                {visible.length > 0 && <Button size="sm" variant="outline" onClick={() => setExpanded(allOpen ? [] : visible.map(item => item.id))}>
                  {allOpen ? 'Collapse all' : 'Expand all'}
                </Button>}
              </div>
            </div>
            {!items.length ? (
              <p role="alert" className="card p-5">The FAQ is unavailable. Reload the page or contact the Help desk.</p>
            ) : !visible.length ? (
              <div className="card p-6 text-center">
                <h2 className="font-semibold">No matching questions</h2>
                {matches.length ? (
                  <Button variant="link" className="mt-2" onClick={() => changeTopic('')}>Show matches in all topics ({matches.length})</Button>
                ) : <p className="mt-1 text-sm text-brand-text-muted">Try fewer words, or clear your filters to browse all topics.</p>}
              </div>
            ) : (
              <Accordion type="multiple" value={open} onValueChange={setExpanded} className="space-y-5">
                {(query.trim() ? [''] : topic ? [topic] : categories).map(group => (
                  <div key={group}>
                    {group && <h2 className="mb-2 font-semibold">{group}</h2>}
                    <div className="card divide-y divide-brand-border overflow-hidden">
                      {visible.filter(item => !group || item.category === group).map(item => (
                        <AccordionItem key={item.id} value={item.id} className="border-0 data-[state=open]:bg-primary/5">
                          <AccordionTrigger data-faq-id={item.id}
                            className="min-w-0 gap-4 px-4 text-[15px] font-semibold leading-snug hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5">
                            <span className="min-w-0 [overflow-wrap:anywhere]">
                              {query.trim() && !topic && <span className="mb-1 block text-xs font-medium text-brand-gold-text">{item.category}</span>}
                              {item.question}
                            </span>
                          </AccordionTrigger>
                          <AccordionContent className="px-4 sm:px-5">
                            <Answer item={item} isAdmin={isAdmin} />
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </div>
                  </div>
                ))}
              </Accordion>
            )}
            <div className="card mt-5 flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <LifeBuoy aria-hidden="true" className="size-5 shrink-0 text-brand-gold-text" />
                <span className="text-sm font-medium">Still need help?</span>
              </div>
              <Button asChild size="sm" variant="outline"><Link to={paths.helpDesk}>Open Help desk <ArrowUpRight /></Link></Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
