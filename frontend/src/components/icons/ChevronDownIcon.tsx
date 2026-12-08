import React from 'react';
import { ChevronDown } from 'lucide-react';

// lucide's ChevronDown (shadcn/ui's icon set).
export const ChevronDownIcon: React.FC<{ className?: string }> = ({ className }) => <ChevronDown className={className} aria-hidden="true" />;
