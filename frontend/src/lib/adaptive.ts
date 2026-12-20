// The server owns due dates and grading. This engine only chooses among the
// eligible cards in a round, without reading the answers or changing intervals.
type Candidate = { key: string; kind: 'quiz' | 'flashcard'; card: {
  moduleId?: string; stage?: number; lapses?: number; dueAt?: number;
} };
type Previous = { moduleId?: string; right: boolean; retryKey?: string; missed?: ReadonlySet<string> };

export function priority(item: Candidate, now: number) {
  const c = item.card;
  const overdue = Math.min(7, Math.max(0, (now - (c.dueAt ?? now)) / 86400000));
  const weak = (c.lapses || 0) > 0 && (c.stage ?? 0) < 2;
  return (weak ? 12 : 0) + Math.min(c.lapses || 0, 5) + Math.max(0, 4 - (c.stage ?? 0)) + overdue;
}

export function chooseNext<T extends Candidate>(items: T[], now: number, previous?: Previous) {
  // Rank the complete pool before a quick round is capped at ten.
  if (!previous) return {
    ordered: [...items].sort((a, b) => priority(b, now) - priority(a, now)),
    reason: 'Selected by missed answers, review stage and time overdue.',
  };
  // Unseen items come first. Once only retries remain, rotate in queue order
  // so two hard questions cannot crowd out the others.
  if (items.length && items.every(item => previous.missed?.has(item.key))) {
    return { ordered: [...items], reason: items.length === 1
      ? 'Try this one again while the explanation is fresh.'
      : 'Revisit the questions you missed, one at a time.' };
  }
  let best = -1, high = -Infinity;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    // If possible leave a different question between a miss and its retry.
    if (previous.missed?.has(item.key) || (items.length > 1 && item.key === previous.retryKey)) continue;
    const same = previous.moduleId && previous.moduleId === item.card.moduleId;
    const bonus = same ? (previous.right ? -6 : 30) : 0;
    const score = priority(item, now) + bonus;
    if (score > high) { best = i; high = score; }
  }
  const ordered = [...items];
  if (best > 0) ordered.unshift(...ordered.splice(best, 1));
  const next = ordered[0];
  let reason = 'Selected by missed answers, review stage and time overdue.';
  if (next) {
    if (next.key === previous.retryKey) reason = 'Try this one again while the explanation is fresh.';
    else if (!previous.right && previous.moduleId && next.card.moduleId === previous.moduleId) reason = 'Practice the same module from another angle before moving on.';
    else if (previous.right && previous.moduleId && next.card.moduleId !== previous.moduleId) reason = 'You got that one. Switch topics to practice recalling the next idea independently.';
    else if (previous.retryKey) reason = 'Take a short break from that question. It will come back this round.';
  }
  return { ordered, reason };
}
