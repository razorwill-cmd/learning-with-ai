// Safe CSV cell formatting (neutralizes spreadsheet formula injection) and RFC 4180 / Anki TSV flashcard parsing.

export const csvCell = (val: unknown): string => {
  let s = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const detectDelimiter = (text: string): string => {
  // Normalize line endings so offset accounting never drifts on Windows CRLF Anki exports.
  const norm = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = norm.split('\n');
  let dataStart = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) { dataStart += line.length + 1; continue; }
    if (trimmed.startsWith('#') && !/[\t,;]/.test(trimmed)) {
      const m = trimmed.match(/^#separator\s*:\s*(tab|semicolon|comma|\t|;|,)$/i);
      if (m) {
        const v = m[1].toLowerCase();
        if (v === 'tab' || v === '\t') return '\t';
        if (v === 'semicolon' || v === ';') return ';';
        if (v === 'comma' || v === ',') return ',';
      }
      dataStart += line.length + 1;
      continue;
    }
    break;
  }
  let inQuotes = false;
  let tabs = 0;
  let semis = 0;
  let commas = 0;
  let started = false;
  for (let i = Math.min(dataStart, norm.length); i < norm.length; i++) {
    const ch = norm[i];
    if (ch === '"') {
      if (inQuotes && norm[i + 1] === '"') { i++; continue; }
      inQuotes = !inQuotes;
      started = true;
    } else if (!inQuotes && ch === '\n') {
      if (started) break;
    } else if (!inQuotes) {
      if (ch === '\t') tabs++;
      else if (ch === ';') semis++;
      else if (ch === ',') commas++;
      if (ch !== ' ' && ch !== '\t' && ch !== '\n') started = true;
    }
  }
  if (tabs > 0 && tabs >= commas && tabs >= semis) return '\t';
  if (semis > 0 && commas === 0) return ';';
  return ',';
};

export interface ParsedFlashcards {
  cards: { front: string; back: string }[];
  error?: string;
}

export const parseFlashcardCsv = (raw: string): ParsedFlashcards => {
  const csv = raw.replace(/^\uFEFF/, '');
  if (!csv.trim()) return { cards: [] };
  const delim = detectDelimiter(csv);
  const cards: { front: string; back: string }[] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let atFieldStart = true;
  let sawFirstDataRow = false;

  const finishRow = () => {
    row.push(field);
    field = '';
    atFieldStart = true;
    // Skip blank lines and leading single-column Anki comment directives (e.g. #separator:tab),
    // while preserving legitimate multi-column cards whose front starts with '#' (e.g. '#include', '#fff').
    const nonEmpty = row.some(c => c.trim().length > 0);
    const isAnkiDirective = !sawFirstDataRow && row.length === 1 && row[0].trim().startsWith('#');
    if (nonEmpty && !isAnkiDirective) {
      const front = (row[0] ?? '').trim();
      const back = (row[1] ?? '').trim();
      if (front && back) {
        const isHeader = !sawFirstDataRow && front.toLowerCase() === 'front' && back.toLowerCase() === 'back';
        sawFirstDataRow = true;
        if (!isHeader) cards.push({ front, back });
      }
    }
    row = [];
  };

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"') {
        if (csv[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else {
        field += ch;
      }
    } else if (atFieldStart && ch === '"') {
      quoted = true;
      atFieldStart = false;
    } else if (ch === delim) {
      row.push(field);
      field = '';
      atFieldStart = true;
    } else if (ch === '\r') {
      if (csv[i + 1] === '\n') i++;
      finishRow();
    } else if (ch === '\n') {
      finishRow();
    } else {
      if (atFieldStart && ch === ' ') {
        // Ignore leading whitespace before an opening quote; keep it if plain text follows.
        let j = i;
        while (j < csv.length && csv[j] === ' ') j++;
        if (csv[j] === '"') { i = j - 1; continue; }
      }
      field += ch;
      atFieldStart = false;
    }
  }

  if (quoted) {
    return { cards: [], error: 'The CSV file has an unclosed quote. Check the formatting and try again.' };
  }
  if (row.length > 0 || field.length > 0) finishRow();
  return { cards };
};
