import React from 'react';
import { SunMoon } from 'lucide-react';

// lucide's SunMoon (shadcn/ui's icon set).
export const AppearanceIcon: React.FC<{ className?: string }> = ({ className }) => <SunMoon className={className} aria-hidden="true" />;
