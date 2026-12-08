import React from 'react';
import { Pin } from 'lucide-react';

// lucide's Pin (shadcn/ui's icon set), filled.
export const PinIcon: React.FC<{ className?: string }> = ({ className }) => <Pin className={className} fill="currentColor" aria-hidden="true" />;
