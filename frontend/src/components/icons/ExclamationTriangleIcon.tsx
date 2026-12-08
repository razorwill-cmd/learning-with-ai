import React from 'react';
import { TriangleExclamationPoint } from 'lucide-react';

// lucide's TriangleExclamationPoint (shadcn/ui's icon set).
export const ExclamationTriangleIcon: React.FC<{ className?: string }> = ({ className }) => <TriangleExclamationPoint className={className} aria-hidden="true" />;
