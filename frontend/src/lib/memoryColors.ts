import type { MemoryStrength } from '../services/db';

export const STRENGTHS: MemoryStrength[] = ['strong', 'fading', 'weak', 'unstarted'];
export const STRENGTH: Record<MemoryStrength, { fill: string; label: string; badge: string }> = {
  strong: { fill: '#10b981', label: 'Strong', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  fading: { fill: '#f59e0b', label: 'Fading soon', badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  weak: { fill: '#ef4444', label: 'Weak spot', badge: 'bg-red-500/15 text-red-400 border-red-500/30' },
  unstarted: { fill: '#94a3b8', label: 'Not started', badge: 'bg-brand-text/10 text-brand-text-muted border-brand-border' },
};
