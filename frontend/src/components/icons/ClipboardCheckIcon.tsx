import React from 'react';
import { ClipboardCheck } from 'lucide-react';

// lucide's ClipboardCheck (shadcn/ui's icon set).
export const ClipboardCheckIcon: React.FC<{ className?: string }> = ({ className }) => <ClipboardCheck className={className} aria-hidden="true" />;
