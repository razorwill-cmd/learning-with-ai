import React from 'react';
import { MessagesSquare } from 'lucide-react';

// lucide's MessagesSquare (shadcn/ui's icon set).
export const ChatBubbleLeftRightIcon: React.FC<{ className?: string }> = ({ className }) => <MessagesSquare className={className} aria-hidden="true" />;
