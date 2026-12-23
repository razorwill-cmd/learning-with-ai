import type { Flashcard, ReviewCard, ReviewResult } from '../services/db';

export type Item =
  | { kind: 'quiz'; key: string; card: ReviewCard }
  | { kind: 'flashcard'; key: string; card: Flashcard };

export interface Recall {
  item: Item;
  guessed: boolean;
  answer: string;
  explanation?: string;
}

export interface Round {
  size: number;
  limit: number;
  source: string;
  queue: Item[];
  missed: Set<string>;
  back: Map<string, number>;
  recall: Map<string, Recall>;
  skipped: number;
}

// Alternate due flashcards with the server's ordered questions.
export function mix(cards: ReviewCard[], flashcards: Flashcard[]) {
  const out: Item[] = [];
  for (let i = 0; i < Math.max(cards.length, flashcards.length); i++) {
    if (cards[i]) out.push({ kind: 'quiz', key: `q:${cards[i].moduleId}:${cards[i].position}`, card: cards[i] });
    if (flashcards[i]) out.push({ kind: 'flashcard', key: `f:${flashcards[i].id}`, card: flashcards[i] });
  }
  return out;
}

export function sourceOf(item: Item) {
  return item.kind === 'flashcard' ? 'flashcards' : 'course:' + item.card.planId;
}

export function selectItems(items: Item[], source: string) {
  return source ? items.filter(item => sourceOf(item) === source) : items;
}

export function beginRound(items: Item[], limit = 0, source = ''): Round {
  const queue = limit ? items.slice(0, limit) : items;
  return { size: queue.length, limit, source, queue, missed: new Set(), back: new Map(), recall: new Map(), skipped: 0 };
}

// Count unique attempts. A retry never overwrites the original mistake.
export function recordAnswer(round: Round, right: boolean, guessed: boolean, result: ReviewResult | null, nextAt?: number): Round {
  const [item, ...queue] = round.queue;
  const missed = new Set(round.missed);
  const back = new Map(round.back);
  const recall = new Map(round.recall);
  if (nextAt !== undefined) back.set(item.key, nextAt);
  if ((!right || guessed) && !recall.has(item.key)) {
    recall.set(item.key, {
      item, guessed, answer: item.kind === 'flashcard' ? item.card.back : result?.correctOption ?? '',
      explanation: result?.explanation,
    });
  }
  if (!right) {
    missed.add(item.key);
    queue.push(item);
  }
  return { ...round, queue, missed, back, recall };
}

// Unanswered items are still due. A missed item left in the retry queue was already graded.
export function leaveItems(round: Round, count: number): Round {
  const skipped = round.queue.slice(0, count).filter(item => !round.missed.has(item.key)).length;
  return { ...round, queue: round.queue.slice(count), size: round.size - skipped, skipped: round.skipped + skipped };
}
