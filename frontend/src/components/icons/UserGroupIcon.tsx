import React from 'react';
import { UsersRound } from 'lucide-react';

// lucide's UsersRound (shadcn/ui's icon set).
export const UserGroupIcon: React.FC<{ className?: string }> = ({ className }) => <UsersRound className={className} aria-hidden="true" />;
