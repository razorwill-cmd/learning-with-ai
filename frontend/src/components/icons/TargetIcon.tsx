import React from 'react';
import { Target } from 'lucide-react';

// lucide's Target (shadcn/ui's icon set).
export const TargetIcon: React.FC<{ className?: string }> = ({ className }) => <Target className={className} aria-hidden="true" />;
