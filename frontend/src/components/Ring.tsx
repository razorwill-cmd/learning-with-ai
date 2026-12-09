import React from 'react';
import { Label, PolarAngleAxis, PolarRadiusAxis, RadialBar, RadialBarChart } from 'recharts';
import { ChartConfig, ChartContainer } from '@/src/components/ui/chart';

const ringConfig = { done: { label: 'Complete', color: 'rgb(var(--accent))' } } satisfies ChartConfig;

// A course's progress as a small shadcn/ui radial chart: a full-circle bar on the border-coloured track, the
// percent in the middle.
export const Ring: React.FC<{ percent: number; size?: number }> = ({ percent, size = 48 }) => (
  <div role="img" aria-label={`${percent}% complete`} className="flex-shrink-0" style={{ width: size, height: size }}>
    <ChartContainer config={ringConfig} className="aspect-square h-full w-full">
      <RadialBarChart data={[{ name: 'done', done: Math.min(100, percent), fill: 'var(--color-done)' }]} startAngle={90} endAngle={-270}
        innerRadius="76%" outerRadius="100%" margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
        <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
        <RadialBar dataKey="done" background={{ fill: 'rgb(var(--border))' }} cornerRadius={8} />
        <PolarRadiusAxis tick={false} tickLine={false} axisLine={false}>
          <Label
            content={({ viewBox }) => viewBox && 'cx' in viewBox ? (
              <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="central" className="fill-foreground text-xs font-semibold tabular-nums">{percent}</text>
            ) : null}
          />
        </PolarRadiusAxis>
      </RadialBarChart>
    </ChartContainer>
  </div>
);
