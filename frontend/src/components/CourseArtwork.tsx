import { useId } from 'react';

// A stack of glass pages. The fill and edges inherit the learner's accent.
export function CourseArtwork() {
  const id = useId();
  const page = 'M88 56l86-38q10-4 20 0l86 38q14 6 0 12l-86 38q-10 4-20 0L88 68q-14-6 0-12Z';
  const paint = (name: string) => 'url(#' + id + name + ')';
  return (
    <svg className="course-art" viewBox="0 0 360 190" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'glass'} x1="0" y1="0" x2="1" y2=".7">
          <stop stopColor="currentColor" stopOpacity=".58" />
          <stop offset=".42" stopColor="currentColor" stopOpacity=".13" />
          <stop offset=".86" stopColor="currentColor" stopOpacity=".32" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".72" />
        </linearGradient>
        <linearGradient id={id + 'edge'}>
          <stop stopColor="currentColor" stopOpacity=".65" />
          <stop offset=".41" stopColor="currentColor" stopOpacity=".22" />
          <stop offset=".5" stopColor="currentColor" stopOpacity=".95" />
          <stop offset=".53" stopColor="currentColor" stopOpacity=".36" />
          <stop offset=".94" stopColor="currentColor" stopOpacity=".12" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".75" />
        </linearGradient>
        <radialGradient id={id + 'halo'}>
          <stop stopColor="currentColor" stopOpacity=".25" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="186" cy="138" rx="160" ry="50" fill={paint('halo')} />
      <g stroke="currentColor" strokeOpacity=".38">
        <ellipse cx="184" cy="109" rx="163" ry="46" transform="rotate(-13 184 109)" strokeDasharray="3 5" />
        <path d="M24 56h35l59 29M320 152h-29l-51-27M248 40l30-19h38" />
        {[ [24,56], [320,152], [316,21], [44,162], [330,59] ].map(([x,y]) =>
          <circle key={x} cx={x} cy={y} r="3" fill="currentColor" fillOpacity=".6" />)}
      </g>
      {[56, 28, 0].map((y,i) => (
        <g key={y} transform={'translate(0 ' + y + ')'} stroke="currentColor" strokeLinejoin="round" opacity={.45 + i * .275}>
          <path d="M81 62v11q0 4 7 7l86 38q10 4 20 0l86-38q7-3 7-7V62l-103 44z" fill={paint('edge')} />
          <path d={page} fill="rgb(var(--surface))" />
          <path d={page} fill={paint('glass')} />
          <path d="m90 64 85 38q9 4 18 0l85-38" stroke="white" strokeOpacity=".55" />
        </g>
      ))}
      <g transform="translate(184 61) scale(1 .6)" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <circle r="35" strokeWidth="3" fill={paint('halo')} />
        <path d="m-15 1 10 10 21-23" />
      </g>
    </svg>
  );
}
