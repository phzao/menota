'use client';

import { useActionState } from 'react';

import { FormAlert } from '@/components/form-alert';
import { SubmitButton } from '@/components/submit-button';
import { decideNumberingAction } from '@/lib/actions/settings';
import { EMPTY_FORM_STATE } from '@/lib/form-state';

interface NumberingFormProps {
  currentSeries: string;
  afterRestore: boolean;
}

const SERIES_PATTERN = '[1-9]\\d{0,4}';

export function NumberingForm({
  currentSeries,
  afterRestore,
}: NumberingFormProps) {
  const [state, action] = useActionState(
    decideNumberingAction,
    EMPTY_FORM_STATE,
  );
  const seriesInput = (
    <input
      name="series"
      inputMode="numeric"
      pattern={SERIES_PATTERN}
      className="short"
      aria-label="Número da série nova"
      defaultValue={state.values.series ?? ''}
    />
  );

  if (!afterRestore) {
    return (
      <details>
        <summary>Trocar a série</summary>
        <form action={action} className="form">
          <FormAlert state={state} />
          <input type="hidden" name="decision" value="new_series" />
          <label className="inline">
            Nova série (1 a 5 dígitos): {seriesInput}
          </label>
          <small className="hint">
            Só é preciso trocar se esta empresa também emite pelo portal da
            NFS-e ou por outro sistema usando a série {currentSeries}. Use uma
            série que nenhum deles usa.
          </small>
          <label className="inline">
            <input type="checkbox" name="confirm" /> Confirmo que nenhum outro
            sistema usa a série informada.
          </label>
          <SubmitButton label="Trocar série" pendingLabel="Salvando…" />
        </form>
      </details>
    );
  }

  return (
    <form action={action} className="form">
      <FormAlert state={state} />
      <fieldset className="choices">
        <legend>Como continuar depois da restauração</legend>
        <label className="inline">
          <input
            type="radio"
            name="decision"
            value="new_series"
            defaultChecked
          />{' '}
          Usar uma série nova (recomendado): {seriesInput}
        </label>
        <small className="hint">
          É o caminho seguro: nenhuma nota nova pode repetir um número já usado.
          Escolha uma série que nenhum outro sistema, nem o portal da NFS-e, usa
          para esta empresa.
        </small>
        <label className="inline">
          <input type="radio" name="decision" value="continue_series" />{' '}
          Continuar na série atual ({currentSeries})
        </label>
        <small className="hint">
          Só se você tem certeza de que nenhuma nota foi emitida depois do
          backup, por este ou outro sistema, inclusive o portal. A série não
          pode ter notas incertas ou com atenção.
        </small>
      </fieldset>
      <label className="inline">
        <input type="checkbox" name="confirm" /> Confirmo a afirmação da opção
        escolhida. Esta confirmação fica registrada.
      </label>
      <SubmitButton label="Registrar decisão" pendingLabel="Registrando…" />
    </form>
  );
}
