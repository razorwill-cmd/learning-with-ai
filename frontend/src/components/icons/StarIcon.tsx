import React from 'react';
import { Star } from 'lucide-react';

// lucide's Star (shadcn/ui's icon set), filled.
export const StarIcon: React.FC<{ className?: string }> = ({ className }) => <Star className={className} fill="currentColor" aria-hidden="true" />;
