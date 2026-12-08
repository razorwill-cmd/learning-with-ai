import React from 'react';
import { Search } from 'lucide-react';

// lucide's Search (shadcn/ui's icon set).
export const SearchIcon: React.FC<{ className?: string }> = ({ className }) => <Search className={className} aria-hidden="true" />;
