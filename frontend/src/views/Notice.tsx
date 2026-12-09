import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/src/components/ui/button';

export const Notice: React.FC<{ title: string; text: string; action?: string; onAction?: () => void }> = ({ title, text, action, onAction }) => {
  const navigate = useNavigate();
  return (
    <div className="page grid place-items-center">
      <div className="card w-full max-w-md p-8 text-center">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-brand-text-muted">{text}</p>
        <div className="mt-6 flex justify-center gap-2">
          {action && <Button onClick={onAction}>{action}</Button>}
          <Button variant={action ? 'outline' : 'default'} onClick={() => navigate('/')}>Go to dashboard</Button>
        </div>
      </div>
    </div>
  );
};
