import React from 'react';
import { ArrowUp } from 'lucide-react';

// lucide's ArrowUp (shadcn/ui's icon set).
export const ArrowUpIcon: React.FC<{ className?: string }> = ({ className }) => <ArrowUp className={className} aria-hidden="true" />;
