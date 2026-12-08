import React from 'react';
import { Settings } from 'lucide-react';

// lucide's Settings (shadcn/ui's icon set).
export const SettingsIcon: React.FC<{ className?: string }> = ({ className }) => <Settings className={className} aria-hidden="true" />;
