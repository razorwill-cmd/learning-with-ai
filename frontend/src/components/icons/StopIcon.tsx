import React from 'react';
import { Square } from 'lucide-react';

// lucide's Square (shadcn/ui's icon set), filled.
export const StopIcon: React.FC<{ className?: string }> = ({ className }) => <Square className={className} fill="currentColor" aria-hidden="true" />;
