import React, { useId, useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import { ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from '@/src/components/ui/chart';

// The app's charts in shadcn/ui's area style (Recharts inside ChartContainer): soft gradient fills, a light
// horizontal grid, no axis lines, a dot tooltip. The first series follows the accent colour, as shadcn's themes do.

// A fill that fades from the series colour at the top to nearly clear at the bottom.
const Fade: React.FC<{ id: string; color: string }> = ({ id, color }) => (
  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
    <stop offset="5%" stopColor={color} stopOpacity={0.8} />
    <stop offset="95%" stopColor={color} stopOpacity={0.1} />
  </linearGradient>
);
const useFillIds = (...names: string[]) => { const base = useId().replace(/:/g, ''); return Object.fromEntries(names.map(n => [n, `${base}-${n}`])); };

const VELOCITY_MARGIN = { left: 20, right: 20, top: 8 };
const SCORE_MARGIN = { left: 0, right: 12, top: 8 };
const SPEND_MARGIN = { left: 16, right: 16, top: 6 };
const SCORE_TICKS = [0, 25, 50, 75, 100];
const PASS_LABEL = { value: 'Pass', position: 'insideTopRight' as const, fontSize: 11, fill: 'rgb(var(--muted))' };

const velocityConfig = {
  lessons: { label: 'Lessons', color: 'rgb(var(--accent))' },
  quizzes: { label: 'Quizzes', color: 'hsl(var(--chart-2))' },
} satisfies ChartConfig;

// Lessons finished and module quizzes graded each week, stacked.
export const VelocityChart: React.FC<{ weeks: { weekLabel: string; lessons: number; quizzes: number }[] }> = React.memo(({ weeks }) => {
  const fill = useFillIds('lessons', 'quizzes');
  return (
    <ChartContainer config={velocityConfig} className="mt-6 aspect-auto h-56 w-full">
      <AreaChart data={weeks} margin={VELOCITY_MARGIN} accessibilityLayer>
        <defs><Fade id={fill.lessons} color="var(--color-lessons)" /><Fade id={fill.quizzes} color="var(--color-quizzes)" /></defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="weekLabel" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
        <Area dataKey="quizzes" type="monotone" isAnimationActive={false} fill={`url(#${fill.quizzes})`} fillOpacity={0.4} stroke="var(--color-quizzes)" stackId="a" />
        <Area dataKey="lessons" type="monotone" isAnimationActive={false} fill={`url(#${fill.lessons})`} fillOpacity={0.4} stroke="var(--color-lessons)" stackId="a" />
        <ChartLegend content={<ChartLegendContent />} />
      </AreaChart>
    </ChartContainer>
  );
});

const scoreConfig = { score: { label: 'Score', color: 'rgb(var(--accent))' } } satisfies ChartConfig;

// Passed quiz scores in order, with the 70% pass line marked; the quiz's name shows in the tooltip.
export const ScoreArea: React.FC<{ scores: { label: string; score: number }[] }> = React.memo(({ scores }) => {
  const fill = useFillIds('score');
  const data = useMemo(() => scores.map((s, i) => ({ ...s, n: i + 1 })), [scores]);
  return (
    <ChartContainer config={scoreConfig} className="aspect-auto h-44 w-full">
      <AreaChart data={data} margin={SCORE_MARGIN} accessibilityLayer>
        <defs><Fade id={fill.score} color="var(--color-score)" /></defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="n" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
        <YAxis domain={[0, 100]} ticks={SCORE_TICKS} tickLine={false} axisLine={false} width={32} />
        <ReferenceLine y={70} stroke="hsl(var(--muted-foreground, 0 0% 45%))" strokeDasharray="4 4" label={PASS_LABEL} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" labelFormatter={(_, payload) => payload?.[0]?.payload?.label} formatter={(value, _n, item) => (
          <><span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />Score<span className="ml-auto pl-3 font-mono font-medium tabular-nums text-foreground">{String(value)}%</span></>
        )} />} />
        <Area dataKey="score" type="monotone" isAnimationActive={false} fill={`url(#${fill.score})`} fillOpacity={0.4} stroke="var(--color-score)" />
      </AreaChart>
    </ChartContainer>
  );
});

const spendConfig = { cost: { label: 'Spend', color: 'rgb(var(--accent))' } } satisfies ChartConfig;

// Daily AI spend, with the number of calls in the tooltip.
export const SpendArea: React.FC<{ days: { day: string; cost: number; calls: number }[]; usd: (n: number) => string }> = React.memo(({ days, usd }) => {
  const fill = useFillIds('cost');
  return (
    <ChartContainer config={spendConfig} className="aspect-auto h-28 w-full">
      <AreaChart data={days} margin={SPEND_MARGIN} accessibilityLayer>
        <defs><Fade id={fill.cost} color="var(--color-cost)" /></defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={6} minTickGap={24} tickFormatter={(d: string) => d.slice(5)} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" formatter={(value, _n, item) => (
          <><span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />Spend<span className="ml-auto pl-3 font-mono font-medium tabular-nums text-foreground">{usd(Number(value))}</span><span className="w-full text-muted-foreground">{item.payload.calls} calls</span></>
        )} />} />
        <Area dataKey="cost" type="monotone" isAnimationActive={false} fill={`url(#${fill.cost})`} fillOpacity={0.4} stroke="var(--color-cost)" />
      </AreaChart>
    </ChartContainer>
  );
});
