import React from 'react';
import { Maximize2 } from 'lucide-react';

// lucide's Maximize2 (shadcn/ui's icon set).
export const ExpandIcon: React.FC<{ className?: string }> = ({ className }) => <Maximize2 className={className} aria-hidden="true" />;
