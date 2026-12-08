import React from 'react';
import { MessageSquare } from 'lucide-react';

// lucide's MessageSquare (shadcn/ui's icon set).
export const ChatBubbleIcon: React.FC<{ className?: string }> = ({ className }) => <MessageSquare className={className} aria-hidden="true" />;
