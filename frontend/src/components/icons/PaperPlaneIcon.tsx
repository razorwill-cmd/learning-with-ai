import React from 'react';
import { Send } from 'lucide-react';

// lucide's Send (shadcn/ui's icon set).
export const PaperPlaneIcon: React.FC<{ className?: string }> = ({ className }) => <Send className={className} aria-hidden="true" />;
