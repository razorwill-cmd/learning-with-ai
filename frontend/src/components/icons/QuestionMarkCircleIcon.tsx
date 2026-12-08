import React from 'react';
import { CircleQuestionMark } from 'lucide-react';

// lucide's CircleQuestionMark (shadcn/ui's icon set).
export const QuestionMarkCircleIcon: React.FC<{ className?: string }> = ({ className }) => <CircleQuestionMark className={className} aria-hidden="true" />;
