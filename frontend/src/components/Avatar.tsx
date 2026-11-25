import React, { useId } from 'react';
import { UserAvatar } from '../types';

type Tone = 'accent' | 'cyan' | 'violet' | 'amber';
const c = (t: Tone, a = 1) => `rgb(var(--${t}) / ${a})`;
const line = (t: Tone, w = 4, a = 1) => ({ fill: 'none', stroke: c(t, a), strokeWidth: w, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });

// Marks built from the dashboard's own parts, on a 64 x 64 grid. Colors are theme
// tokens, so they follow light and dark mode. The ids are stored with each user.
const ART: Record<UserAvatar, { name: string; tone: Tone; art: (t: Tone, id: string) => React.ReactNode }> = {
  avatar01: { name: 'Route', tone: 'accent', art: t => <><path d="M17 43h9q4 0 4-4V27q0-4 4-4h4" {...line(t)} /><circle cx="17" cy="43" r="4" fill={c(t)} /><circle cx="45" cy="23" r="6" {...line(t, 4)} /></> },
  avatar02: { name: 'Dial', tone: 'amber', art: t => <><path d="M19 44a17 17 0 1 1 26 0" {...line(t, 5, 0.3)} /><path d="M19 44a17 17 0 0 1 17-27" {...line(t, 5)} /><path d="M32 33l8-9" {...line(t, 4)} /><circle cx="32" cy="33" r="4" fill={c(t)} /></> },
  avatar03: { name: 'Tide', tone: 'cyan', art: (t, id) => <><clipPath id={id}><circle cx="32" cy="32" r="18" /></clipPath><circle cx="32" cy="32" r="18" fill={c(t, 0.14)} /><g clipPath={`url(#${id})`}><path d="M12 31q10-8 20 0t20 0v24H12z" fill={c(t, 0.45)} /><path d="M12 37q10 7 20 0t20 0v20H12z" fill={c(t)} /></g></> },
  avatar04: { name: 'Leaf', tone: 'violet', art: t => <><path d="M18 46V30q0-14 14-14h14v16q0 14-14 14z" fill={c(t)} /><path d="M18 46l17-17" {...line(t, 3)} style={{ stroke: 'rgb(var(--surface))' }} /></> },
  avatar05: { name: 'Compass', tone: 'accent', art: t => <><circle cx="32" cy="32" r="17" {...line(t, 3, 0.4)} /><path d="M42 22l-6 14-14 6 6-14z" fill={c(t)} /><circle cx="32" cy="32" r="2.6" fill="rgb(var(--surface))" /></> },
  avatar06: { name: 'Orbit', tone: 'cyan', art: t => <><ellipse cx="32" cy="32" rx="20" ry="8.5" transform="rotate(-32 32 32)" {...line(t, 3, 0.55)} /><circle cx="32" cy="32" r="8" fill={c(t)} /><circle cx="47" cy="20" r="4" fill={c(t)} /></> },
  avatar07: { name: 'Levels', tone: 'violet', art: t => <>{[[18, 14], [26.5, 24], [35, 19], [43.5, 30]].map(([x, h], i) => <rect key={i} x={x - 1} y={47 - h} width="6" height={h} rx="3" fill={c(t, i === 3 ? 1 : 0.45 + i * 0.1)} />)}</> },
  avatar08: { name: 'Summit', tone: 'amber', art: t => <><path d="M13 45l13-22 7 11 5-7 13 18z" fill={c(t, 0.4)} /><path d="M13 45l13-22 13 22z" fill={c(t)} /><circle cx="44" cy="20" r="4" fill={c(t)} /></> },
  avatar09: { name: 'Crossing', tone: 'cyan', art: t => <><path d="M20 15v34M44 15v34M15 24h34M15 41h34" {...line(t, 3, 0.35)} /><path d="M20 49V41h24V24h5" {...line(t, 4)} /><circle cx="44" cy="32.5" r="5" fill={c(t)} /></> },
  avatar10: { name: 'Crescent', tone: 'accent', art: t => <><path d="M41 44A16 16 0 1 1 34 16a13 13 0 0 0 7 28z" fill={c(t)} /><circle cx="44" cy="26" r="3" fill={c(t, 0.6)} /></> },
  avatar11: { name: 'Pulse', tone: 'amber', art: t => <><circle cx="32" cy="32" r="19" fill={c(t, 0.14)} /><circle cx="32" cy="32" r="12" fill={c(t, 0.35)} /><circle cx="32" cy="32" r="6" fill={c(t)} /></> },
  avatar12: { name: 'Steps', tone: 'violet', art: t => <><path d="M16 46h9v-9h9v-9h9v-9h5" {...line(t, 5)} /><path d="M16 46h9M25 37h9" {...line(t, 5)} /></> },
};

export const AVATARS = Object.keys(ART) as UserAvatar[];
export const avatarName = (a: UserAvatar) => (ART[a] || ART.avatar01).name;

export const Avatar: React.FC<{ avatar: UserAvatar; className?: string }> = ({ avatar, className }) => {
  const id = useId().replace(/:/g, '');
  const a = ART[avatar] || ART.avatar01;
  return (
    <svg viewBox="0 0 64 64" className={`rounded-full ${className || ''}`} aria-hidden="true">
      <rect width="64" height="64" fill="rgb(var(--surface-2))" />
      <rect width="64" height="64" fill={c(a.tone, 0.07)} />
      <circle cx="32" cy="32" r="28.5" fill="none" stroke="rgb(var(--muted))" strokeOpacity=".55" strokeWidth="2.4" strokeDasharray="1 4.6" />
      {a.art(a.tone, id)}
    </svg>
  );
};
