import React from 'react';
import { Lightbulb } from 'lucide-react';

// lucide's Lightbulb (shadcn/ui's icon set).
export const LightBulbIcon: React.FC<{ className?: string }> = ({ className }) => <Lightbulb className={className} aria-hidden="true" />;
