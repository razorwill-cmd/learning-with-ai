import React from 'react';
import { Plus } from 'lucide-react';

// lucide's Plus (shadcn/ui's icon set).
export const PlusIcon: React.FC<{ className?: string }> = ({ className }) => <Plus className={className} aria-hidden="true" />;
