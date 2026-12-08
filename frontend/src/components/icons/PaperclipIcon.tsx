import React from 'react';
import { Paperclip } from 'lucide-react';

// lucide's Paperclip (shadcn/ui's icon set).
export const PaperclipIcon: React.FC<{ className?: string }> = ({ className }) => <Paperclip className={className} aria-hidden="true" />;
