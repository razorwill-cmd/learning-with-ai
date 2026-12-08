import React from 'react';
import { MessageCircleMore } from 'lucide-react';

// lucide's MessageCircleMore (shadcn/ui's icon set).
export const ChatBubbleOvalLeftEllipsisIcon: React.FC<{ className?: string }> = ({ className }) => <MessageCircleMore className={className} aria-hidden="true" />;
