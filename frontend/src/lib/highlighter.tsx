import * as React from 'react';
import { createHighlighterCore, type GrammarState, type HighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';

// shadcn/ui's Shiki setup for the Code Block (lib/highlighter), with more languages, as courses can be about any of
// them. Each loads the first time it is used. Shiki's JavaScript engine: no WebAssembly.
const languages = {
  bash: () => import('@shikijs/langs/shellscript'),
  c: () => import('@shikijs/langs/c'),
  cpp: () => import('@shikijs/langs/cpp'),
  csharp: () => import('@shikijs/langs/csharp'),
  css: () => import('@shikijs/langs/css'),
  diff: () => import('@shikijs/langs/diff'),
  go: () => import('@shikijs/langs/go'),
  html: () => import('@shikijs/langs/html'),
  java: () => import('@shikijs/langs/java'),
  javascript: () => import('@shikijs/langs/javascript'),
  json: () => import('@shikijs/langs/json'),
  jsx: () => import('@shikijs/langs/jsx'),
  kotlin: () => import('@shikijs/langs/kotlin'),
  markdown: () => import('@shikijs/langs/markdown'),
  php: () => import('@shikijs/langs/php'),
  python: () => import('@shikijs/langs/python'),
  r: () => import('@shikijs/langs/r'),
  ruby: () => import('@shikijs/langs/ruby'),
  rust: () => import('@shikijs/langs/rust'),
  sql: () => import('@shikijs/langs/sql'),
  swift: () => import('@shikijs/langs/swift'),
  tsx: () => import('@shikijs/langs/tsx'),
  typescript: () => import('@shikijs/langs/typescript'),
  yaml: () => import('@shikijs/langs/yaml'),
};

const aliases: Record<string, keyof typeof languages> = {
  'c++': 'cpp', cs: 'csharp', golang: 'go', js: 'javascript', kt: 'kotlin', md: 'markdown', py: 'python', python3: 'python',
  rb: 'ruby', rs: 'rust', sh: 'bash', shell: 'bash', shellscript: 'bash', ts: 'typescript', yml: 'yaml', zsh: 'bash', console: 'bash',
};

let highlighter: Promise<HighlighterCore> | undefined;

function getHighlighter() {
  highlighter ??= createHighlighterCore({
    themes: [import('@shikijs/themes/github-light'), import('@shikijs/themes/github-dark')],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  return highlighter;
}

function getLanguage(language: string) {
  const name = language.trim().toLowerCase();
  if (name === 'ansi') return name;
  if (name in languages) return name as keyof typeof languages;
  return aliases[name] ?? null;
}

// Loads a language and returns a highlighter for it, or null for a language that is not listed.
export async function loadHighlighter(language: string) {
  const lang = getLanguage(language);
  if (!lang) return null;
  const shiki = await getHighlighter();
  if (lang !== 'ansi' && !shiki.getLoadedLanguages().includes(lang)) await shiki.loadLanguage(languages[lang]);

  return {
    // One React node per line, and the grammar state after the last line (pass it back to carry on).
    highlight(code: string, state?: GrammarState) {
      const tokenize = (text: string) =>
        shiki.codeToTokens(text, { lang, themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false, grammarState: state }).tokens;
      const tokens = lang === 'ansi' ? code.split('\n').flatMap(line => tokenize(line)) : tokenize(code);
      return {
        lines: tokens.map(line => line.map((token, index) => (
          <span key={index} style={token.htmlStyle as React.CSSProperties} className="text-[color:var(--shiki-light)] dark:text-[color:var(--shiki-dark)]">
            {token.content}
          </span>
        ))),
        state: shiki.getLastGrammarState(tokens),
      };
    },
  };
}
