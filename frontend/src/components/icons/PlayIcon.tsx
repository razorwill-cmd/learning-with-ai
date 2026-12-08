import React from 'react';
import { Play } from 'lucide-react';

// lucide's Play (shadcn/ui's icon set), filled.
export const PlayIcon: React.FC<{ className?: string }> = ({ className }) => <Play className={className} fill="currentColor" aria-hidden="true" />;
