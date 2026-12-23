import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createThinkFilter, formatSseEvent, parseStreamedLessonMarkdown } from './lessonStreamFormat';

test('formatSseEvent emits named SSE event with self-describing JSON payload', () => {
  const statusChunk = formatSseEvent({
    type: 'status',
    phase: 'analyzing',
    message: 'Analyzing source material...',
    progress: 20,
  });
  assert.equal(
    statusChunk,
    'event: status\ndata: {"type":"status","phase":"analyzing","message":"Analyzing source material...","progress":20}\n\n',
  );

  const tokenChunk = formatSseEvent({ type: 'token', text: '## Intro\nHello' });
  assert.equal(
    tokenChunk,
    'event: token\ndata: {"type":"token","text":"## Intro\\nHello"}\n\n',
  );

  const doneChunk = formatSseEvent({
    type: 'done',
    status: 'complete',
    lessonId: 'les-1',
    partsCount: 4,
    sourcesCount: 2,
    referencesChecked: false,
  });
  assert.match(doneChunk, /^event: done\ndata: \{.*"status":"complete".*"lessonId":"les-1".*\}\n\n$/);

  const errChunk = formatSseEvent({
    type: 'error',
    message: 'Rate limited',
    code: 429,
    retryable: true,
  });
  assert.match(errChunk, /^event: error\ndata: \{.*"code":429.*"retryable":true.*\}\n\n$/);
});

test('parseStreamedLessonMarkdown splits sections, code blocks, mermaid diagrams, media, and sources', () => {
  const md = [
    '# Redundant Lesson Title',
    '',
    '## Hook and Intuition',
    'Imagine storing ingredients in labeled jars.',
    '<!-- sources: 1, 99, 2 -->',
    '',
    '## First Code Example',
    'Here is a runnable snippet:',
    '',
    '```python',
    'sugar_grams = 250',
    'print(sugar_grams)',
    '```',
    '',
    'And sample terminal output stays inline:',
    '',
    '```text',
    '250',
    '```',
    '',
    '## Flow Overview',
    '```mermaid',
    'flowchart LR',
    '  A["Input"] --> B["Output"]',
    '```',
    '*Notice how values flow from left to right.*',
    '',
    '[[image:1|A labeled jar on a kitchen counter.]]',
    '[[video:1|Great 3-minute walkthrough of variables.]]',
  ].join('\n');

  const parts = parseStreamedLessonMarkdown(md, {
    research: {
      notes: 'Notes',
      sources: [
        { title: 'Doc A', url: 'https://example.com/a' },
        { title: 'Doc B', url: 'https://example.com/b' },
      ],
    },
    media: {
      images: [
        {
          src: 'https://upload.wikimedia.org/wikipedia/commons/jar.jpg',
          caption: 'Default caption',
          article: 'Jar',
          page: 'https://en.wikipedia.org/wiki/Jar',
        },
      ],
      videos: [{ id: 'dQw4w9WgXcQ', title: 'Variables 101', channel: 'CS Edu' }],
    },
  });

  // Redundant H1 is dropped; first section has header + valid deduplicated sources (99 dropped).
  assert.equal(parts[0].type, 'explanation');
  assert.equal(parts[0].header, 'Hook and Intuition');
  assert.equal(parts[0].content, 'Imagine storing ingredients in labeled jars.');
  assert.deepEqual(parts[0].sources, [1, 2]);

  // Code section: intro prose, runnable python code block, then prose keeping plaintext output fence inline.
  assert.equal(parts[1].type, 'explanation');
  assert.equal(parts[1].header, 'First Code Example');
  assert.equal(parts[2].type, 'code');
  assert.equal(parts[2].language, 'python');
  assert.match(parts[2].content, /sugar_grams = 250/);
  assert.equal(parts[3].type, 'explanation');
  assert.match(parts[3].content, /```text\n250\n```/);

  // Section starting immediately with a mermaid block keeps its header above the diagram.
  assert.equal(parts[4].type, 'explanation');
  assert.equal(parts[4].header, 'Flow Overview');
  assert.equal(parts[5].type, 'diagram');
  assert.match(parts[5].content, /flowchart LR/);
  assert.equal(parts[5].caption, 'Notice how values flow from left to right.');

  // Media directives resolved via attachMedia.
  assert.equal(parts[6].type, 'image');
  assert.equal(parts[6].image.caption, 'A labeled jar on a kitchen counter.');
  assert.equal(parts[7].type, 'video');
  assert.equal(parts[7].video.id, 'dQw4w9WgXcQ');
});

test('parseStreamedLessonMarkdown strips think tags and falls back cleanly on plain markdown', () => {
  const parts = parseStreamedLessonMarkdown('<think>internal planning</think>\nSimple short explanation.');
  assert.deepEqual(parts, [{ type: 'explanation', content: 'Simple short explanation.' }]);
});

test('createThinkFilter strips reasoning tags split across arbitrary token chunks', () => {
  const filter = createThinkFilter();
  let out = '';
  for (const chunk of ['Hello ', '<thi', 'nk>secret ', 'plan</thi', 'nk>world', '!']) {
    out += filter.push(chunk);
  }
  out += filter.flush();
  assert.equal(out, 'Hello world!');
});

test('parseStreamedLessonMarkdown handles CRLF, # comments inside code fences, and unclosed trailing fences', () => {
  const md = [
    '# Lesson Header',
    '',
    '## Working with Scripts',
    'Run the script below:',
    '',
    '```bash',
    '## Not a markdown heading',
    'echo "hello"',
    '```',
    '',
    '## Truncated Example',
    '```python',
    '# still inside unclosed fence',
    'x = 42',
  ].join('\r\n');

  const parts = parseStreamedLessonMarkdown(md);
  assert.equal(parts[0].type, 'explanation');
  assert.equal(parts[0].header, 'Working with Scripts');
  assert.equal(parts[1].type, 'code');
  assert.equal(parts[1].language, 'bash');
  assert.match(parts[1].content, /## Not a markdown heading/);
  assert.equal(parts[2].type, 'explanation');
  assert.equal(parts[2].header, 'Truncated Example');
  assert.equal(parts[3].type, 'code');
  assert.equal(parts[3].language, 'python');
  assert.match(parts[3].content, /x = 42/);
});
