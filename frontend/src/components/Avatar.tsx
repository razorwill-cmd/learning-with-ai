import React, { useId } from 'react';
import { Avatar as ShadAvatar, AvatarFallback } from '@/src/components/ui/avatar';
import { UserAvatar } from '../types';

const c = (a = 1) => `rgb(var(--accent) / ${a})`;
const line = (w = 4, a = 1) => ({
  fill: 'none',
  stroke: c(a),
  strokeWidth: w,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

// Marks built from the dashboard's own geometry on a 64 x 64 grid.
// All 12 avatars inherit the active site theme accent and adapt to light/dark mode.
const ART: Record<UserAvatar, { name: string; art: (id: string) => React.ReactNode }> = {
  avatar01: {
    name: 'Route',
    art: () => (
      <>
        <path d="M17 43h9q4 0 4-4V27q0-4 4-4h4" {...line()} />
        <circle cx="17" cy="43" r="4" fill={c()} />
        <circle cx="45" cy="23" r="6" {...line(4)} />
      </>
    ),
  },
  avatar02: {
    name: 'Dial',
    art: () => (
      <>
        <path d="M19 44a17 17 0 1 1 26 0" {...line(5, 0.28)} />
        <path d="M19 44a17 17 0 0 1 17-27" {...line(5)} />
        <path d="M32 33l8-9" {...line(4)} />
        <circle cx="32" cy="33" r="4" fill={c()} />
      </>
    ),
  },
  avatar03: {
    name: 'Tide',
    art: id => (
      <>
        <clipPath id={id}>
          <circle cx="32" cy="32" r="18" />
        </clipPath>
        <circle cx="32" cy="32" r="18" fill={c(0.14)} />
        <g clipPath={`url(#${id})`}>
          <path d="M12 31q10-8 20 0t20 0v24H12z" fill={c(0.45)} />
          <path d="M12 37q10 7 20 0t20 0v20H12z" fill={c()} />
        </g>
      </>
    ),
  },
  avatar04: {
    name: 'Leaf',
    art: () => (
      <>
        <path d="M18 46V30q0-14 14-14h14v16q0 14-14 14z" fill={c()} />
        <path d="M18 46l17-17" {...line(3)} style={{ stroke: 'rgb(var(--surface))' }} />
      </>
    ),
  },
  avatar05: {
    name: 'Compass',
    art: () => (
      <>
        <circle cx="32" cy="32" r="17" {...line(3, 0.4)} />
        <path d="M42 22l-6 14-14 6 6-14z" fill={c()} />
        <circle cx="32" cy="32" r="2.6" fill="rgb(var(--surface))" />
      </>
    ),
  },
  avatar06: {
    name: 'Orbit',
    art: () => (
      <>
        <ellipse cx="32" cy="32" rx="20" ry="8.5" transform="rotate(-32 32 32)" {...line(3, 0.55)} />
        <circle cx="32" cy="32" r="8" fill={c()} />
        <circle cx="47" cy="20" r="4" fill={c()} />
      </>
    ),
  },
  avatar07: {
    name: 'Levels',
    art: () => (
      <>
        {[
          [18, 14],
          [26.5, 24],
          [35, 19],
          [43.5, 30],
        ].map(([x, h], i) => (
          <rect key={i} x={x - 1} y={47 - h} width="6" height={h} rx="3" fill={c(i === 3 ? 1 : 0.45 + i * 0.1)} />
        ))}
      </>
    ),
  },
  avatar08: {
    name: 'Summit',
    art: () => (
      <>
        <path d="M13 45l13-22 7 11 5-7 13 18z" fill={c(0.4)} />
        <path d="M13 45l13-22 13 22z" fill={c()} />
        <circle cx="44" cy="20" r="4" fill={c()} />
      </>
    ),
  },
  avatar09: {
    name: 'Crossing',
    art: () => (
      <>
        <path d="M20 15v34M44 15v34M15 24h34M15 41h34" {...line(3, 0.32)} />
        <path d="M20 49V41h24V24h5" {...line(4)} />
        <circle cx="44" cy="32.5" r="5" fill={c()} />
      </>
    ),
  },
  avatar10: {
    name: 'Crescent',
    art: () => (
      <>
        <path d="M41 44A16 16 0 1 1 34 16a13 13 0 0 0 7 28z" fill={c()} />
        <circle cx="44" cy="26" r="3" fill={c(0.6)} />
      </>
    ),
  },
  avatar11: {
    name: 'Pulse',
    art: () => (
      <>
        <circle cx="32" cy="32" r="19" fill={c(0.14)} />
        <circle cx="32" cy="32" r="12" fill={c(0.35)} />
        <circle cx="32" cy="32" r="6" fill={c()} />
      </>
    ),
  },
  avatar12: {
    name: 'Steps',
    art: () => (
      <>
        <path d="M16 46h9v-9h9v-9h9v-9h5" {...line(5)} />
        <path d="M16 46h9M25 37h9" {...line(5)} />
      </>
    ),
  },
};

export const AVATARS = Object.keys(ART) as UserAvatar[];
export const avatarName = (a: UserAvatar) => (ART[a] || ART.avatar01).name;

export const Avatar: React.FC<{ avatar: UserAvatar; className?: string; size?: 'default' | 'sm' | 'lg' }> = ({ avatar, className, size }) => {
  const id = useId().replace(/:/g, '');
  const glowId = `${id}-g`;
  const a = ART[avatar] || ART.avatar01;
  return (
    <ShadAvatar size={size} className={className} aria-hidden="true">
    <AvatarFallback className="overflow-hidden bg-transparent">
    <svg viewBox="0 0 64 64" className="size-full rounded-full" data-avatar={avatar}>
      <defs>
        <radialGradient id={glowId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor={c(0.2)} />
          <stop offset="100%" stopColor={c(0.03)} />
        </radialGradient>
      </defs>
      <rect width="64" height="64" fill="rgb(var(--surface-2))" />
      <rect width="64" height="64" fill={`url(#${glowId})`} />
      <circle
        cx="32"
        cy="32"
        r="28.5"
        fill="none"
        stroke={c(0.4)}
        strokeWidth="2"
        strokeDasharray="1.2 4.6"
      />
      {a.art(id)}
    </svg>
    </AvatarFallback>
    </ShadAvatar>
  );
};
