import React from 'react';
import { Volume2 } from 'lucide-react';

// lucide's Volume2 (shadcn/ui's icon set).
export const SpeakerIcon: React.FC<{ className?: string }> = ({ className }) => <Volume2 className={className} aria-hidden="true" />;
