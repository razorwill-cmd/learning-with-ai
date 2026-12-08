import React from 'react';
import { ArrowRight } from 'lucide-react';

// lucide's ArrowRight (shadcn/ui's icon set).
export const ArrowRightIcon: React.FC<{ className?: string }> = ({ className }) => <ArrowRight className={className} aria-hidden="true" />;
