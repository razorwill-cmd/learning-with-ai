import React from 'react';
import { Clipboard } from 'lucide-react';

// lucide's Clipboard (shadcn/ui's icon set).
export const ClipboardIcon: React.FC<{ className?: string }> = ({ className }) => <Clipboard className={className} aria-hidden="true" />;
