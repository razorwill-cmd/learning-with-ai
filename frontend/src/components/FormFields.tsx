import React from 'react';
import type { FieldStore } from '@formisch/react';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/src/components/ui/field';
import { Input } from '@/src/components/ui/input';
import { Textarea } from '@/src/components/ui/textarea';

// Formisch fields drawn with shadcn/ui Field: label, control, optional hint, and the Valibot message once the field is wrong.
type Store = FieldStore<any, any>;
type Own = { field: Store; id: string; label: React.ReactNode; hint?: React.ReactNode; labelClassName?: string };
type Managed = 'id' | 'name' | 'value' | 'onChange' | 'onBlur' | 'onFocus' | 'ref';

const describedBy = (id: string, hint: React.ReactNode, invalid: boolean) =>
  [hint ? `${id}-hint` : '', invalid ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

const Shell: React.FC<Own & { children: React.ReactNode }> = ({ field, id, label, hint, labelClassName, children }) => {
  const invalid = field.errors !== null;
  return (
    <Field data-invalid={invalid || undefined}>
      <FieldLabel htmlFor={id} className={labelClassName}>{label}</FieldLabel>
      {children}
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      {invalid && <FieldError id={`${id}-error`}>{field.errors?.[0]}</FieldError>}
    </Field>
  );
};

export const TextField: React.FC<Own & Omit<React.ComponentProps<'input'>, Managed>> = ({ field, id, label, hint, labelClassName, ...input }) => {
  const invalid = field.errors !== null;
  return (
    <Shell field={field} id={id} label={label} hint={hint} labelClassName={labelClassName}>
      <Input {...field.props} {...input} id={id} value={(field.input as string | undefined) ?? ''}
        aria-invalid={invalid || undefined} aria-describedby={describedBy(id, hint, invalid)} />
    </Shell>
  );
};

export const TextAreaField: React.FC<Own & Omit<React.ComponentProps<'textarea'>, Managed>> = ({ field, id, label, hint, labelClassName, ...area }) => {
  const invalid = field.errors !== null;
  return (
    <Shell field={field} id={id} label={label} hint={hint} labelClassName={labelClassName}>
      <Textarea {...field.props} {...area} id={id} value={(field.input as string | undefined) ?? ''}
        aria-invalid={invalid || undefined} aria-describedby={describedBy(id, hint, invalid)} />
    </Shell>
  );
};
