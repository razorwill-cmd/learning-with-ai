import React from 'react';
import { Menu } from 'lucide-react';

// lucide's Menu (shadcn/ui's icon set).
export const MenuIcon: React.FC<{ className?: string }> = ({ className }) => <Menu className={className} aria-hidden="true" />;
