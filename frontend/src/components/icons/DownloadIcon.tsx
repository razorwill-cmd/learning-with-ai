import React from 'react';
import { Download } from 'lucide-react';

// lucide's Download (shadcn/ui's icon set).
export const DownloadIcon: React.FC<{ className?: string }> = ({ className }) => <Download className={className} aria-hidden="true" />;
