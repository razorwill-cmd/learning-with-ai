import React from 'react';
import { useNavigate } from 'react-router-dom';

export const Notice: React.FC<{ title: string; text: string; action?: string; onAction?: () => void }> = ({ title, text, action, onAction }) => {
  const navigate = useNavigate();
  return (
    <div className="page grid place-items-center">
      <div className="card w-full max-w-md p-8 text-center">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-brand-text-muted">{text}</p>
        <div className="mt-6 flex justify-center gap-2">
          {action && <button className="btn-primary" onClick={onAction}>{action}</button>}
          <button className={action ? 'btn-quiet' : 'btn-primary'} onClick={() => navigate('/')}>Go to dashboard</button>
        </div>
      </div>
    </div>
  );
};
