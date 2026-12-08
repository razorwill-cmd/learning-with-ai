import React from 'react';
import { ShieldCheck } from 'lucide-react';

// lucide's ShieldCheck (shadcn/ui's icon set).
export const ShieldCheckIcon: React.FC<{ className?: string }> = ({ className }) => <ShieldCheck className={className} aria-hidden="true" />;
