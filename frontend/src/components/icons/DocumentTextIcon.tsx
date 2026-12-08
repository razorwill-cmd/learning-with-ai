import React from 'react';
import { FileText } from 'lucide-react';

// lucide's FileText (shadcn/ui's icon set).
export const DocumentTextIcon: React.FC<{ className?: string }> = ({ className }) => <FileText className={className} aria-hidden="true" />;
