import { readdirSync, readFileSync, writeFileSync } from 'fs';
import { extractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';
const dir = process.argv[2];
for (const f of readdirSync(dir).sort()) {
  if (!/\.(pdf|docx)$/.test(f)) continue;
  const bytes = readFileSync(`${dir}/${f}`);
  const t = performance.now();
  let out;
  try {
    if (f.endsWith('.pdf')) {
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await extractText(pdf, { mergePages: false });
      out = { pages: text };
      await pdf?.destroy?.();
    } else if (f.endsWith('.docx')) {
      out = { text: (await mammoth.extractRawText({ buffer: bytes })).value };
    } else continue;
  } catch (e) { out = { error: String(e?.name || e) + ': ' + String(e?.message || '').slice(0, 200) }; }
  out.ms = Math.round(performance.now() - t);
  writeFileSync(`${dir}/expected/${f}.json`, JSON.stringify(out));
  console.log(f, out.error ? `error ${out.error}` : out.pages ? `${out.pages.length} pages` : `${out.text.length} chars`, `${out.ms} ms`);
}
