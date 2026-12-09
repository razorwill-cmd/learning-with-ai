import React, { useId, useMemo } from 'react';
import { Label, PolarAngleAxis, PolarRadiusAxis, RadialBar, RadialBarChart } from 'recharts';
import { ScoreArea } from './AreaCharts';
import { ChartConfig, ChartContainer } from '@/src/components/ui/chart';
import { Table, TableBody, TableRow, TableCell } from '@/src/components/ui/table';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/src/components/ui/collapsible';
import { ChevronRight } from 'lucide-react';

const gaugeConfig = { score: { label: 'Quiz average', color: 'rgb(var(--accent))' } } satisfies ChartConfig;
const GAUGE_BG = { fill: 'rgb(var(--text) / .08)' };

// shadcn/ui radial chart: a 270° bar for the quiz average on a faint track, the score in the middle and the
// pass mark under it.
export const ScoreGauge: React.FC<{ value: number | null }> = React.memo(({ value }) => {
  const data = useMemo(() => [{ name: 'score', score: value ?? 0, fill: 'var(--color-score)' }], [value]);
  return (
    <div role="img" aria-label={value === null ? 'No quiz passed yet' : `Quiz average ${value} percent. The pass mark is 70.`}>
      <ChartContainer config={gaugeConfig} className="mx-auto aspect-square w-full max-w-[220px]">
        <RadialBarChart data={data} startAngle={225} endAngle={-45} innerRadius="74%" outerRadius="94%">
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
          <RadialBar dataKey="score" isAnimationActive={false} background={GAUGE_BG} cornerRadius={12} />
          <PolarRadiusAxis tick={false} tickLine={false} axisLine={false}>
            <Label
              content={({ viewBox }) => viewBox && 'cx' in viewBox ? (
                <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                  <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-4xl font-semibold tabular-nums">{value === null ? '–' : `${value}%`}</tspan>
                  <tspan x={viewBox.cx} y={(viewBox.cy || 0) + 26} className="fill-muted-foreground text-xs">Pass mark 70%</tspan>
                </text>
              ) : null}
            />
          </PolarRadiusAxis>
        </RadialBarChart>
      </ChartContainer>
    </div>
  );
});

export const FillGauge: React.FC<{ percent: number; caption: string }> = React.memo(({ percent, caption }) => {
  const id = useId().replace(/:/g, '');
  const y = 180 - (160 * Math.min(100, percent)) / 100;
  const wave = (dy: number, amp: number) => `M20 ${y + dy}C60 ${y + dy - amp} 80 ${y + dy + amp} 110 ${y + dy}S160 ${y + dy - amp} 180 ${y + dy}V190H20Z`;
  return (
    <svg viewBox="0 0 200 190" className="mx-auto w-full max-w-[220px]" role="img" aria-label={`${percent} percent complete, ${caption}`}>
      <clipPath id={id}><circle cx="100" cy="100" r="78" /></clipPath>
      <circle cx="100" cy="100" r="78" fill="rgb(var(--text) / .06)" />
      {percent > 0 && <g clipPath={`url(#${id})`}><path d={wave(-6, 10)} fill="rgb(var(--amber) / .35)" /><path d={wave(0, -10)} fill="rgb(var(--amber))" /></g>}
      <circle cx="100" cy="100" r="85" fill="none" stroke="rgb(var(--muted))" strokeOpacity=".6" strokeWidth="4" strokeDasharray="1 6" />
      <g><rect x="52" y="76" width="96" height="50" rx="16" fill="rgb(var(--surface) / .88)" /><text x="100" y="101" textAnchor="middle" fontSize="22" fontWeight="500" fill="rgb(var(--text))">{percent}%</text><text x="100" y="117" textAnchor="middle" fontSize="12" fill="rgb(var(--muted))">{caption}</text></g>
    </svg>
  );
});

// Passed quizzes only: one hue, pass line marked, value on hover or focus, names in the table below.
export const ScoreBars: React.FC<{ scores: { label: string; score: number }[] }> = React.memo(({ scores }) => (
  <div>
    <ScoreArea scores={scores} />
    <Collapsible className="mt-3 text-sm"><CollapsibleTrigger className="group flex cursor-pointer items-center gap-1.5 text-brand-text-muted"><ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />Show as a table</CollapsibleTrigger><CollapsibleContent>
      <Table className="mt-2"><TableBody>{scores.map((s, i) => <TableRow key={i}><TableCell>{s.label}</TableCell><TableCell className="text-right tabular-nums">{s.score}%</TableCell></TableRow>)}</TableBody></Table></CollapsibleContent>
    </Collapsible>
  </div>
));
