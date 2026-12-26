'use server';

import { redirect } from 'next/navigation';

import type { OperationView } from '@/lib/api-types';
import { formText } from '@/lib/form-state';
import type {
  IssueFormValues,
  IssueReview,
  ReviewedTemplate,
} from '@/lib/issuance-form';
import {
  issuanceRequest,
  issueFormErrors,
  issueReview,
  parseAmount,
  reviewProblem,
  unmaskedDocument,
} from '@/lib/issuance-form';
import type { IssueState, SimilarCheck } from '@/lib/issue-state';
import { errorMessage, pendingCheckWarning } from '@/lib/messages';
import type { PendingCheck } from '@/lib/operation-status';
import { withNotice } from '@/lib/return-path';
import { localStatus, serviceTemplates } from '@/lib/server/local-api';
import {
  cancelOperation,
  confirmRejection,
  correctRejection,
  discardEvent,
  discardOperation,
  issueOperation,
  operationByIdempotencyKey,
  reconcileEvent,
  reconcileOperation,
  reconcilePending,
  resolveOperation,
  similarOperations,
  syncCancellation,
  transmitEventWithCurrentCertificate,
  transmitOperationWithCurrentCertificate,
} from '@/lib/server/operations-api';

const IDEMPOTENCY_KEY = /^[a-zA-Z0-9_.:-]{1,128}$/;
const INTENT_CONFIRM = 'confirm';
const INTENT_EDIT = 'edit';
const NOTE_PATH = (id: string) => `/notas/${encodeURIComponent(id)}`;
const RETURN_PATHS = new Set(['/pendencias', '/notas']);
const MANUAL_OUTCOMES = new Set(['authorized', 'rejected']);
const EVIDENCE_MIN = 10;
const NOT_FOUND = 'not_found';
const UNKNOWN_OUTCOMES = new Set([
  'api_unreachable',
  'api_timeout',
  'unexpected_response',
  'internal_error',
]);
const STALE_TEMPLATE_ERRORS = new Set([
  'service_template_changed',
  'service_template_unavailable',
]);

function issueValues(form: FormData): IssueFormValues {
  return {
    templateId: formText(form, 'templateId'),
    description: formText(form, 'description'),
    amount: formText(form, 'amount'),
    competenceDate: formText(form, 'competenceDate'),
    takerDocument: formText(form, 'takerDocument'),
    takerName: formText(form, 'takerName'),
  };
}

function backTo(form: FormData, id: string): string {
  const requested = form.get('returnTo');
  return typeof requested === 'string' && RETURN_PATHS.has(requested)
    ? requested
    : NOTE_PATH(id);
}

function reviewedTemplateFrom(form: FormData): ReviewedTemplate | null {
  const updatedAt = formText(form, 'reviewTemplateUpdatedAt');
  if (!updatedAt) return null;
  return {
    updatedAt,
    name: formText(form, 'reviewTemplateName'),
    description: formText(form, 'reviewTemplateDescription'),
  };
}

function reviewedFrom(form: FormData): IssueReview | null {
  const environment = form.get('reviewEnvironment');
  const series = form.get('reviewSeries');
  const issuedAt = form.get('reviewIssuedAt');
  const template = reviewedTemplateFrom(form);
  if (
    (environment !== 'restricted' && environment !== 'production') ||
    typeof series !== 'string' ||
    typeof issuedAt !== 'string' ||
    template === null
  ) {
    return null;
  }
  return { environment, series, issuedAt, template };
}

async function templateForReview(
  templateId: string,
): Promise<ReviewedTemplate | string> {
  const templates = await serviceTemplates();
  if (!templates.ok) return templates.error;
  const chosen = templates.data.find((template) => template.id === templateId);
  if (!chosen) return 'service_template_unavailable';
  return {
    updatedAt: chosen.updatedAt,
    name: chosen.name,
    description: chosen.description,
  };
}

async function similarFor(
  values: IssueFormValues,
  contributorId: string,
  environment: IssueReview['environment'],
  idempotencyKey: string,
): Promise<SimilarCheck> {
  const amount = parseAmount(values.amount);
  if (amount === null) return { available: false };
  const result = await similarOperations(
    {
      contributorId,
      environment,
      taker: unmaskedDocument(values.takerDocument),
      amount,
    },
    idempotencyKey,
  );
  return result.ok
    ? { available: true, items: result.data.items }
    : { available: false };
}

function issued(editing: IssueState, operation: OperationView): IssueState {
  return { ...editing, phase: 'result', operation };
}

interface Confirmation {
  editing: IssueState;
  values: IssueFormValues;
  contributorId: string;
  current: Pick<IssueReview, 'environment' | 'series'>;
  idempotencyKey: string;
  now: Date;
}

// Returns the error code when only a new review can continue.
async function confirmIssue(
  form: FormData,
  confirmation: Confirmation,
): Promise<IssueState | string> {
  const { editing, values, idempotencyKey } = confirmation;
  const reviewed = reviewedFrom(form);
  const kept: IssueState = reviewed
    ? { ...editing, phase: 'review', review: reviewed }
    : editing;
  let code: string | null = reviewed
    ? reviewProblem(reviewed, confirmation.current, confirmation.now)
    : 'review_expired';

  if (reviewed && code === null) {
    const result = await issueOperation(
      issuanceRequest(values, {
        contributorId: confirmation.contributorId,
        environment: reviewed.environment,
        series: reviewed.series,
        issuedAt: reviewed.issuedAt,
        ...(reviewed.template
          ? { templateUpdatedAt: reviewed.template.updatedAt }
          : {}),
      }),
      idempotencyKey,
    );
    if (result.ok) return issued(kept, result.data);

    code = result.error;
    const failed: IssueState = {
      ...kept,
      error: errorMessage(result.error, result.details),
      conflictOperationId: result.operationId ?? null,
    };
    if (UNKNOWN_OUTCOMES.has(code)) {
      const existing = await operationByIdempotencyKey(idempotencyKey);
      return existing.ok ? issued(kept, existing.data) : failed;
    }
    if (!STALE_TEMPLATE_ERRORS.has(code)) return failed;
  }

  // The answer of an earlier attempt may have been lost.
  const existing = await operationByIdempotencyKey(idempotencyKey);
  if (existing.ok) return issued(kept, existing.data);
  if (existing.error !== NOT_FOUND) {
    return {
      ...kept,
      error: `Não foi possível conferir se esta nota já foi enviada. ${errorMessage(existing.error)}`,
    };
  }
  return code ?? 'review_expired';
}

export async function issueAction(
  previous: IssueState,
  form: FormData,
): Promise<IssueState> {
  const values = issueValues(form);
  const intent = form.get('intent');
  const now = new Date();
  const errors = issueFormErrors(values, now);
  const editing: IssueState = {
    ...previous,
    phase: 'edit',
    values,
    errors,
    error: null,
    operation: null,
    review: null,
    similar: null,
    conflictOperationId: null,
  };

  if (intent === INTENT_EDIT || Object.keys(errors).length > 0) return editing;

  const idempotencyKey = String(form.get('idempotencyKey') ?? '');
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return { ...editing, error: 'Formulário expirado. Recarregue a página.' };
  }

  const status = await localStatus();
  if (!status.ok) return { ...editing, error: errorMessage(status.error) };
  const { contributorId, environment, dpsSeries } = status.data.settings;
  if (!contributorId)
    return { ...editing, error: errorMessage('issuer_not_configured') };

  let error: string | null = null;
  if (intent === INTENT_CONFIRM) {
    const confirmed = await confirmIssue(form, {
      editing,
      values,
      contributorId,
      current: { environment, series: dpsSeries },
      idempotencyKey,
      now,
    });
    if (typeof confirmed !== 'string') return confirmed;
    error = errorMessage(confirmed);
  }

  const template = await templateForReview(values.templateId);
  if (typeof template === 'string')
    return { ...editing, error: errorMessage(template) };

  return {
    ...editing,
    phase: 'review',
    review: issueReview(
      environment,
      dpsSeries,
      now,
      status.data.clock.skewSeconds,
      template,
    ),
    similar: await similarFor(
      values,
      contributorId,
      environment,
      idempotencyKey,
    ),
    error,
  };
}

async function act(
  form: FormData,
  run: (id: string) => Promise<{ ok: boolean; error?: string }>,
  success: string,
): Promise<never> {
  const id = String(form.get('id') ?? '');
  const result = await run(id);
  const target = backTo(form, String(form.get('operationId') ?? id));
  redirect(
    withNotice(
      target,
      result.ok ? 'ok' : 'erro',
      result.ok ? success : (result.error ?? 'unexpected_response'),
    ),
  );
}

export async function reconcileOperationAction(form: FormData): Promise<void> {
  await act(form, reconcileOperation, 'reconciled');
}

export async function reconcileEventAction(form: FormData): Promise<void> {
  await act(form, reconcileEvent, 'reconciled');
}

export async function transmitOperationAction(form: FormData): Promise<void> {
  const evidence = String(form.get('evidence') ?? '').trim();
  await act(
    form,
    (id) => transmitOperationWithCurrentCertificate(id, evidence),
    'transmitted',
  );
}

export async function discardOperationAction(form: FormData): Promise<void> {
  const evidence = String(form.get('evidence') ?? '').trim();
  await act(form, (id) => discardOperation(id, evidence), 'discarded');
}

export async function transmitEventAction(form: FormData): Promise<void> {
  await act(form, transmitEventWithCurrentCertificate, 'transmitted');
}

export async function discardEventAction(form: FormData): Promise<void> {
  const evidence = String(form.get('evidence') ?? '').trim();
  await act(form, (id) => discardEvent(id, evidence), 'discarded');
}

export async function confirmRejectionAction(form: FormData): Promise<void> {
  const evidence = String(form.get('evidence') ?? '').trim();
  await act(
    form,
    (id) => confirmRejection(id, evidence),
    'rejection_confirmed',
  );
}

export async function correctRejectionAction(form: FormData): Promise<void> {
  const evidence = String(form.get('evidence') ?? '').trim();
  await act(
    form,
    (id) => correctRejection(id, evidence),
    'rejection_corrected',
  );
}

export async function resolveOperationAction(form: FormData): Promise<void> {
  const outcome = String(form.get('outcome') ?? '');
  const evidence = String(form.get('evidence') ?? '').trim();
  const accessKey = String(form.get('accessKey') ?? '').replace(/\s/g, '');
  await act(
    form,
    (id) =>
      MANUAL_OUTCOMES.has(outcome) && evidence.length >= EVIDENCE_MIN
        ? resolveOperation(id, {
            outcome: outcome as 'authorized' | 'rejected',
            evidence,
            ...(accessKey ? { accessKey } : {}),
          })
        : Promise.resolve({ ok: false, error: 'invalid_input' }),
    'resolved',
  );
}

export async function cancelOperationAction(form: FormData): Promise<void> {
  const reasonCode = String(form.get('reasonCode') ?? '');
  const reason = String(form.get('reason') ?? '').trim();
  const idempotencyKey = String(form.get('idempotencyKey') ?? '');
  await act(
    form,
    (id) =>
      IDEMPOTENCY_KEY.test(idempotencyKey)
        ? cancelOperation(id, { reasonCode, reason }, idempotencyKey)
        : Promise.resolve({ ok: false, error: 'invalid_input' }),
    'cancellation_requested',
  );
}

export async function syncCancellationAction(form: FormData): Promise<void> {
  await act(form, syncCancellation, 'cancellation_synced');
}

export async function reconcilePendingAction(): Promise<PendingCheck> {
  const result = await reconcilePending();
  if (!result.ok) {
    return {
      consulted: 0,
      warning: errorMessage(result.error, result.details),
    };
  }
  const { operations, events, skipped, interruptedBy } = result.data;
  return {
    consulted: operations.length + events.length,
    warning: pendingCheckWarning(interruptedBy, skipped),
  };
}
