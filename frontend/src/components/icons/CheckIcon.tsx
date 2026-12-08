import React from 'react';
import { Check } from 'lucide-react';

// lucide's Check (shadcn/ui's icon set).
export const CheckIcon: React.FC<{ className?: string }> = ({ className }) => <Check className={className} aria-hidden="true" />;
