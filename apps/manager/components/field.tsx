import type { ReactNode } from 'react';

import type { Option } from '@/lib/fiscal-options';

interface FieldProps {
  name: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
}

export function Field({ name, label, error, hint, children }: FieldProps) {
  return (
    <div className={error ? 'field field-invalid' : 'field'}>
      <label htmlFor={name}>{label}</label>
      {children}
      {hint ? <small className="hint">{hint}</small> : null}
      {error ? (
        <small className="field-error" role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
}

interface SelectProps {
  name: string;
  options: readonly Option[];
  defaultValue?: string;
  required?: boolean;
  placeholder?: string;
}

export function Select({
  name,
  options,
  defaultValue,
  required,
  placeholder,
}: SelectProps) {
  return (
    <select
      id={name}
      name={name}
      defaultValue={defaultValue ?? ''}
      required={required}
    >
      {placeholder !== undefined ? (
        <option value="">{placeholder}</option>
      ) : null}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
