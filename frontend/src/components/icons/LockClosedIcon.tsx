import React from 'react';
import { Lock } from 'lucide-react';

// lucide's Lock (shadcn/ui's icon set).
export const LockClosedIcon: React.FC<{ className?: string }> = ({ className }) => <Lock className={className} aria-hidden="true" />;
