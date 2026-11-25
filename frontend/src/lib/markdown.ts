import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';

// Everything shown as HTML passes through here, including text written by other users and by the AI.
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer'); }
});

export const renderMarkdown = (text: string): string =>
  DOMPurify.sanitize(marked.parse(text || '', { gfm: true, breaks: true }) as string, {
    USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'img', 'video', 'audio'], FORBID_ATTR: ['style', 'class', 'id'],
  });

export const highlight = (code: string, lang?: string): string => {
  const l = (lang || '').toLowerCase();
  try {
    return DOMPurify.sanitize(hljs.getLanguage(l) ? hljs.highlight(code, { language: l }).value : hljs.highlightAuto(code).value, { ALLOWED_TAGS: ['span'], ALLOWED_ATTR: ['class'] });
  } catch {
    return code.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string));
  }
};
