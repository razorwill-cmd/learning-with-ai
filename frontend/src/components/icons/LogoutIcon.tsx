import React from 'react';
import { LogOut } from 'lucide-react';

// lucide's LogOut (shadcn/ui's icon set).
export const LogoutIcon: React.FC<{ className?: string }> = ({ className }) => <LogOut className={className} aria-hidden="true" />;
