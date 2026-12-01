import React from 'react';

export const AuthLayout: React.FC<{ title: string; intro: string; children: React.ReactNode }> = ({ title, intro, children }) => (
  <div className="h-full overflow-y-auto px-4 pb-10 pt-24">
    <div className="card rise mx-auto w-full max-w-md p-7 sm:p-9">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-brand-text-muted">{intro}</p>
      <div className="mt-7">{children}</div>
    </div>
  </div>
);

export const Field: React.FC<{ id: string; label: string; hint?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>> = ({ id, label, hint, ...rest }) => (
  <div>
    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
    <input id={id} className="field" aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
    {hint && <p id={`${id}-hint`} className="mt-1.5 text-sm text-brand-text-muted">{hint}</p>}
  </div>
);
