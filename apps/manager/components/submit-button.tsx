'use client';

import { useFormStatus } from 'react-dom';

interface SubmitButtonProps {
  label: string;
  pendingLabel: string;
  name?: string;
  value?: string;
  tone?: 'primary' | 'danger' | 'plain';
}

export function SubmitButton({
  label,
  pendingLabel,
  name,
  value,
  tone = 'primary',
}: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      className={tone}
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}
