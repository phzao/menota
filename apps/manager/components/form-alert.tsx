import type { FormState } from '@/lib/form-state';

export function FormAlert({ state }: { state: FormState }) {
  if (!state.error) return null;
  return (
    <p className="notice notice-error" role="alert">
      {state.error}
    </p>
  );
}
