import React from 'react';
import { Printer } from 'lucide-react';

// lucide's Printer (shadcn/ui's icon set).
export const PrinterIcon: React.FC<{ className?: string }> = ({ className }) => <Printer className={className} aria-hidden="true" />;
