import React from 'react';
import { ArrowLeft } from 'lucide-react';

// lucide's ArrowLeft (shadcn/ui's icon set).
export const ArrowLeftIcon: React.FC<{ className?: string }> = ({ className }) => <ArrowLeft className={className} aria-hidden="true" />;
