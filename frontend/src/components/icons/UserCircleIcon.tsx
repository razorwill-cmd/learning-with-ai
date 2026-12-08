import React from 'react';
import { CircleUser } from 'lucide-react';

// lucide's CircleUser (shadcn/ui's icon set).
export const UserCircleIcon: React.FC<{ className?: string }> = ({ className }) => <CircleUser className={className} aria-hidden="true" />;
