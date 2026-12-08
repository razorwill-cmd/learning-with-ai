import React from 'react';
import { List } from 'lucide-react';

// lucide's List (shadcn/ui's icon set).
export const ListIcon: React.FC<{ className?: string }> = ({ className }) => <List className={className} aria-hidden="true" />;
