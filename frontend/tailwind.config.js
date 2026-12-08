import typography from '@tailwindcss/typography';
const v = n => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          bg: v('bg'), well: v('well'), surface: v('surface'), 'surface-light': v('surface-2'), key: v('key'), border: v('border'),
          text: v('text'), 'text-muted': v('muted'), gold: v('accent'), 'gold-light': v('accent-2'), 'gold-text': v('accent-text'), accent: v('accent'), 'on-accent': v('ink'), ink: v('ink'),
          sidebar: v('sidebar'), bar: v('bar'),
          good: v('good'), bad: v('bad'), amber: v('amber'),
        },
      },
      fontFamily: {
        // The Mac's own font on Macs; Inter (bundled) everywhere else.
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Inter Variable"', 'system-ui', 'sans-serif'],
        display: ['-apple-system', 'BlinkMacSystemFont', '"Inter Variable"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'monospace'],
      },
      // Body text 15px (text-sm); 12px (text-xs) is the smallest size anywhere.
      fontSize: { xs: ['0.75rem', '1rem'], sm: ['0.9375rem', '1.375rem'] },
      boxShadow: { card: '0 1px 2px rgb(var(--shadow) / .06), 0 8px 24px -12px rgb(var(--shadow) / .18)', float: '0 24px 60px -20px rgb(var(--shadow) / .45)' },
      typography: {
        DEFAULT: {
          css: {
            '--tw-prose-body': 'rgb(var(--text))', '--tw-prose-headings': 'rgb(var(--text))', '--tw-prose-bold': 'rgb(var(--text))',
            '--tw-prose-links': 'rgb(var(--accent-text))', '--tw-prose-bullets': 'rgb(var(--accent-text))', '--tw-prose-counters': 'rgb(var(--muted))',
            '--tw-prose-quotes': 'rgb(var(--muted))', '--tw-prose-quote-borders': 'rgb(var(--accent-text))', '--tw-prose-hr': 'rgb(var(--border))',
            '--tw-prose-code': 'rgb(var(--accent-text))', '--tw-prose-pre-bg': 'rgb(var(--well))', '--tw-prose-pre-code': 'rgb(var(--text))', '--tw-prose-th-borders': 'rgb(var(--border))', '--tw-prose-td-borders': 'rgb(var(--border))',
            'code::before': { content: 'none' }, 'code::after': { content: 'none' },
            pre: { border: '1px solid rgb(var(--border))', borderRadius: '0.75rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }, // commands in lesson text wrap
            'overflow-wrap': 'anywhere', table: { display: 'block', overflowX: 'auto' },
          },
        },
      },
    },
  },
  plugins: [typography],
};
