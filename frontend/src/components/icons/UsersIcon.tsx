import React from 'react';
import { Users } from 'lucide-react';

// lucide's Users (shadcn/ui's icon set).
export const UsersIcon: React.FC<{ className?: string }> = ({ className }) => <Users className={className} aria-hidden="true" />;
