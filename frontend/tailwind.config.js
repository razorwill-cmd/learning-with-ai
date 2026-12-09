import typography from '@tailwindcss/typography';
import animate from 'tailwindcss-animate';
const v = n => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // dark: follows the app's own switch (Dark, or the frame in Mixed), not the computer's setting.
  darkMode: ['variant', ['&:is([data-theme="dark"] *)', '&:is([data-theme="mixed"] [data-shell] *)']],
  theme: {
    extend: {
      colors: {
        // shadcn/ui names
        border: v('border'), input: v('border'), ring: v('ring'), background: v('bg'), foreground: v('text'),
        primary: { DEFAULT: v('accent'), foreground: v('ink') },
        secondary: { DEFAULT: v('surface-2'), foreground: v('text') },
        destructive: { DEFAULT: v('bad'), foreground: v('bg') },
        muted: { DEFAULT: v('surface-2'), foreground: v('muted') },
        accent: { DEFAULT: v('surface-2'), foreground: v('text') },
        popover: { DEFAULT: v('surface'), foreground: v('text') },
        card: { DEFAULT: v('surface'), foreground: v('text') },
        chart: { 1: 'hsl(var(--chart-1))', 2: 'hsl(var(--chart-2))', 3: 'hsl(var(--chart-3))', 4: 'hsl(var(--chart-4))', 5: 'hsl(var(--chart-5))' },
        sidebar: { DEFAULT: v('sidebar'), foreground: v('text'), primary: v('accent'), 'primary-foreground': v('ink'), accent: v('surface-2'), 'accent-foreground': v('text'), border: v('border'), ring: v('ring') },
        brand: {
          bg: v('bg'), well: v('well'), surface: v('surface'), 'surface-light': v('surface-2'), key: v('key'), border: v('border'),
          text: v('text'), 'text-muted': v('muted'), gold: v('accent'), 'gold-light': v('accent-2'), 'gold-text': v('accent-text'), accent: v('accent'), 'on-accent': v('ink'), ink: v('ink'),
          sidebar: v('sidebar'), bar: v('bar'),
          good: v('good'), bad: v('bad'), amber: v('amber'),
        },
      },
      fontFamily: {
        // The Mac's own font on Macs; Inter (bundled) everywhere else.
        sans: ['"Geist Variable"', 'system-ui', 'sans-serif'],  // shadcn/ui's font
        display: ['"Geist Variable"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'monospace'],
      },
      // Body text 15px (text-sm); 12px (text-xs) is the smallest size anywhere.
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
      keyframes: { 'accordion-down': { from: { height: '0' }, to: { height: 'var(--radix-accordion-content-height)' } }, 'accordion-up': { from: { height: 'var(--radix-accordion-content-height)' }, to: { height: '0' } } },
      animation: { 'accordion-down': 'accordion-down 0.2s ease-out', 'accordion-up': 'accordion-up 0.2s ease-out' },
      boxShadow: { card: '0 1px 3px 0 rgb(0 0 0 / .1), 0 1px 2px -1px rgb(0 0 0 / .1)', float: '0 25px 65px -12px rgb(var(--shadow) / .32), 0 12px 28px -6px rgb(var(--shadow) / .18), 0 0 0 1px rgb(var(--shadow) / .14)' },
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
  plugins: [typography, animate],
};
