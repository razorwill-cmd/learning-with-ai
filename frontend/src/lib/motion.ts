// Smooth scrolling, unless the person asked their system for reduced motion.
export const scrollBehavior = (): ScrollBehavior =>
  (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
