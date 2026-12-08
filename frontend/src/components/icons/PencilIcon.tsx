import React from 'react';
import { Pencil } from 'lucide-react';

// lucide's Pencil (shadcn/ui's icon set).
export const PencilIcon: React.FC<{ className?: string }> = ({ className }) => <Pencil className={className} aria-hidden="true" />;
