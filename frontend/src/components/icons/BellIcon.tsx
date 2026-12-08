import React from 'react';
import { Bell } from 'lucide-react';

// lucide's Bell (shadcn/ui's icon set).
export const BellIcon: React.FC<{ className?: string }> = ({ className }) => <Bell className={className} aria-hidden="true" />;
