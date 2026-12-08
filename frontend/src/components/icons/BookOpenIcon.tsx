import React from 'react';
import { BookOpen } from 'lucide-react';

// lucide's BookOpen (shadcn/ui's icon set).
export const BookOpenIcon: React.FC<{ className?: string }> = ({ className }) => <BookOpen className={className} aria-hidden="true" />;
