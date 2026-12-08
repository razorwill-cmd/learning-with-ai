import React from 'react';
import { House } from 'lucide-react';

// lucide's House (shadcn/ui's icon set).
export const HomeIcon: React.FC<{ className?: string }> = ({ className }) => <House className={className} aria-hidden="true" />;
