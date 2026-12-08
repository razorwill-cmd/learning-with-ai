import React from 'react';
import { Upload } from 'lucide-react';

// lucide's Upload (shadcn/ui's icon set).
export const UploadIcon: React.FC<{ className?: string }> = ({ className }) => <Upload className={className} aria-hidden="true" />;
