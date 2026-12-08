import React from 'react';
import { X } from 'lucide-react';

// lucide's X (shadcn/ui's icon set).
export const XMarkIcon: React.FC<{ className?: string }> = ({ className }) => <X className={className} aria-hidden="true" />;
