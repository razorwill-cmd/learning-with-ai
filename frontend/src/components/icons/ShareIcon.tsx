import React from 'react';
import { Share2 } from 'lucide-react';

// lucide's Share2 (shadcn/ui's icon set).
export const ShareIcon: React.FC<{ className?: string }> = ({ className }) => <Share2 className={className} aria-hidden="true" />;
