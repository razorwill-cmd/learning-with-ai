export type FaqItem = {
  id: string;
  category: string;
  question: string;
  answer: string;
  keywords: string;
  target?: string;
};

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';

// Older pinned posts only had a category, question and answer. A broken entry
// shouldn't prevent the remaining answers from opening.
export function parseFaq(content: string): FaqItem[] {
  let rows: unknown;
  try { rows = JSON.parse(content)?.faqs; } catch { return []; }
  if (!Array.isArray(rows)) return [];
  const ids = new Set<string>();
  const items: FaqItem[] = [];
  rows.forEach((row, index) => {
    const question = text(row?.question);
    const answer = text(row?.answer);
    if (!question || !answer) return;
    const slug = text(row.id);
    const id = /^[a-z][a-z0-9-]*$/.test(slug) && !ids.has(slug) ? slug : String(index + 1);
    ids.add(id);
    items.push({
      id, question, answer, category: text(row.category) || 'General',
      keywords: text(row.keywords), target: text(row.target),
    });
  });
  return items;
}

const normalize = (value: string) => value.toLowerCase().normalize('NFKD')
  .replace(/\p{M}/gu, '').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const filler = new Set('a an the to do does i my can how why is are what where in on for and'.split(' '));

export function searchFaq(items: FaqItem[], query: string): FaqItem[] {
  const phrase = normalize(query);
  if (!phrase) return items;
  const terms = phrase.split(' ').filter(word => !filler.has(word));
  if (!terms.length) terms.push(phrase);
  return items.flatMap(item => {
    const title = normalize(item.question);
    const body = normalize(item.category + ' ' + item.answer + ' ' + item.keywords);
    let score = title.includes(phrase) ? 5 : 0;
    for (const word of terms) {
      if (title.includes(word)) score += 2;
      else if (!body.includes(word)) return [];
    }
    return [{ item, score }];
  }).sort((a, b) => b.score - a.score).map(hit => hit.item);
}
