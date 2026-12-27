import {
  confirmRejectionAction,
  correctRejectionAction,
  discardEventAction,
  discardOperationAction,
  reconcileEventAction,
  reconcileOperationAction,
  resolveOperationAction,
  transmitEventAction,
  transmitOperationAction,
} from '@/lib/actions/operations';
import type { PendingAction } from '@/lib/operation-status';

interface PendingActionsProps {
  actions: readonly PendingAction[];
  operationId: string;
  eventId: string | null;
  returnTo?: '/pendencias';
}

const EVIDENCE_HINT =
  'Descreva a evidência (ex.: consulta no portal da NFS-e em dd/mm, protocolo, print guardado). Fica registrada.';

function Hidden({
  id,
  operationId,
  returnTo,
}: {
  id: string;
  operationId: string;
  returnTo?: string;
}) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="operationId" value={operationId} />
      {returnTo ? (
        <input type="hidden" name="returnTo" value={returnTo} />
      ) : null}
    </>
  );
}

function Evidence({ label }: { label: string }) {
  return (
    <label className="field">
      {label}
      <textarea
        name="evidence"
        rows={2}
        minLength={10}
        maxLength={2000}
        required
      />
    </label>
  );
}

export function PendingActions({
  actions,
  operationId,
  eventId,
  returnTo,
}: PendingActionsProps) {
  return (
    <div className="pending-actions">
      {actions.includes('reconcile') ? (
        <form action={reconcileOperationAction}>
          <Hidden
            id={operationId}
            operationId={operationId}
            returnTo={returnTo}
          />
          <button type="submit">Consultar a Sefin</button>
        </form>
      ) : null}

      {actions.includes('reconcile_event') && eventId ? (
        <form action={reconcileEventAction}>
          <Hidden id={eventId} operationId={operationId} returnTo={returnTo} />
          <button type="submit">Consultar cancelamento</button>
        </form>
      ) : null}

      {actions.includes('transmit_event') && eventId ? (
        <form action={transmitEventAction}>
          <Hidden id={eventId} operationId={operationId} returnTo={returnTo} />
          <button type="submit">
            Transmitir cancelamento com o certificado atual
          </button>
        </form>
      ) : null}

      {actions.includes('discard_event') && eventId ? (
        <details>
          <summary>Descartar cancelamento</summary>
          <form action={discardEventAction} className="form">
            <Hidden
              id={eventId}
              operationId={operationId}
              returnTo={returnTo}
            />
            <Evidence label="Justificativa" />
            <small className="hint">
              O pedido não foi enviado à Sefin. Depois do descarte, é possível
              pedir outro cancelamento.
            </small>
            <button type="submit" className="danger">
              Descartar cancelamento
            </button>
          </form>
        </details>
      ) : null}

      {actions.includes('transmit') || actions.includes('discard') ? (
        <details>
          <summary>
            {actions.includes('transmit')
              ? 'Transmitir com o certificado atual ou descartar'
              : 'Descartar'}
          </summary>
          <form className="form">
            <Hidden
              id={operationId}
              operationId={operationId}
              returnTo={returnTo}
            />
            <Evidence label="Justificativa" />
            <small className="hint">
              {actions.includes('transmit')
                ? 'Transmitir envia o XML já assinado usando o certificado atual (só se for do mesmo CPF/CNPJ). '
                : ''}
              Descartar marca a DPS como nunca enviada; o número fica consumido.
            </small>
            <p className="actions">
              {actions.includes('transmit') ? (
                <button type="submit" formAction={transmitOperationAction}>
                  Transmitir
                </button>
              ) : null}
              {actions.includes('discard') ? (
                <button
                  type="submit"
                  className="danger"
                  formAction={discardOperationAction}
                >
                  Descartar
                </button>
              ) : null}
            </p>
          </form>
        </details>
      ) : null}

      {actions.includes('correct_rejection') ? (
        <details>
          <summary>
            {actions.includes('confirm_rejection')
              ? 'Confirmar ou corrigir a rejeição'
              : 'Corrigir a rejeição'}
          </summary>
          <form className="form">
            <Hidden
              id={operationId}
              operationId={operationId}
              returnTo={returnTo}
            />
            <Evidence label="Evidência" />
            <small className="hint">
              As duas opções consultam a Sefin antes de gravar. Sem uma resposta
              conclusiva, nada muda.
            </small>
            <p className="actions">
              {actions.includes('confirm_rejection') ? (
                <button type="submit" formAction={confirmRejectionAction}>
                  Confirmar que não foi emitida
                </button>
              ) : null}
              <button type="submit" formAction={correctRejectionAction}>
                Corrigir para autorizada
              </button>
            </p>
          </form>
        </details>
      ) : null}

      {actions.includes('resolve') ? (
        <details>
          <summary>Resolver manualmente</summary>
          <form action={resolveOperationAction} className="form">
            <Hidden
              id={operationId}
              operationId={operationId}
              returnTo={returnTo}
            />
            <label className="field">
              Resultado confirmado no portal
              <select name="outcome" defaultValue="authorized">
                <option value="authorized">Autorizada</option>
                <option value="rejected">Rejeitada / não emitida</option>
              </select>
            </label>
            <label className="field">
              Chave de acesso (se autorizada)
              <input name="accessKey" autoComplete="off" />
            </label>
            <Evidence label="Evidência" />
            <small className="hint">{EVIDENCE_HINT}</small>
            <button type="submit">Registrar resolução</button>
          </form>
        </details>
      ) : null}
    </div>
  );
}
