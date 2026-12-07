// Labs are generated with a dark palette. In the light theme the whole page is
// colour-inverted (hue turned back so cyan stays cyan), which works for labs
// already saved without regenerating them. Both themes make the page fill its frame.
export type LabTheme = 'light' | 'dark';

const FILL = 'html{min-height:100%}';
const LIGHT = 'html{filter:invert(1) hue-rotate(180deg);background:#141518}';

export const themeLabHtml = (html: string, theme: LabTheme): string => {
  const style = `<style id="lwa-theme">${FILL}${theme === 'light' ? LIGHT : ''}</style>`;
  return /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, m => m + style) : style + html;
};
