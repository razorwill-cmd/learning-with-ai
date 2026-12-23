import { useId } from 'react';

// Glass tiles and branching paths use the selected accent, including in mixed mode.
export function MapArtwork() {
  const id = useId();
  const nodes = [[48, 69, .58], [105, 25, .43], [111, 117, .52], [247, 29, .52], [298, 87, .55], [220, 116, .35], [170, 68, 1]];
  return (
    <svg className="km-art" viewBox="0 0 344 148" aria-hidden="true" fill="none" stroke="currentColor">
      <defs>
        <linearGradient id={id} x1="0" x2="1" y1="0" y2=".8">
          <stop stopColor="currentColor" stopOpacity=".84" />
          <stop offset=".34" stopColor="currentColor" stopOpacity=".18" />
          <stop offset=".75" stopColor="currentColor" stopOpacity=".4" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".88" />
        </linearGradient>
        <radialGradient id={id + 'glow'}>
          <stop stopColor="currentColor" stopOpacity=".35" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="171" cy="77" rx="165" ry="70" fill={'url(#' + id + 'glow)'} stroke="none" />
      <ellipse cx="174" cy="72" rx="154" ry="51" strokeDasharray="2 6" opacity=".5" transform="rotate(-9 174 72)" />
      <path d="M48 69 105 25 170 68 111 117 48 69H170L247 29 298 87 220 116 170 68 298 87" strokeWidth="1.5" opacity=".75" />
      {nodes.map(([x,y,k]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
          <path d="M-42 0v10l42 27 42-27V0L0 25Z" fill={'url(#' + id + ')'} strokeWidth="2" strokeLinejoin="round" />
          <path d="M0-27 42 0 0 27-42 0Z" fill="rgb(var(--surface))" />
          <path d="M0-27 42 0 0 27-42 0Z" fill={'url(#' + id + ')'} strokeWidth="2" strokeLinejoin="round" />
          <path d="M-37 0 0 23 37 0" stroke="white" strokeOpacity=".63" />
          <ellipse rx="11" ry="7" fill="currentColor" strokeWidth="3" />
        </g>
      ))}
    </svg>
  );
}
