import React from 'react';
import { Trash } from 'lucide-react';

// lucide's Trash (shadcn/ui's icon set).
export const TrashIcon: React.FC<{ className?: string }> = ({ className }) => <Trash className={className} aria-hidden="true" />;
