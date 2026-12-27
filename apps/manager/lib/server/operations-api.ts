import 'server-only';

import {
  isAttemptView,
  isEventView,
  isOperationPage,
  isOperationSituation,
  isOperationView,
  isPendingReconciliation,
  isSimilarOperations,
  listOf,
} from '../api-guards';
import type {
  AttemptView,
  EventView,
  NfseEnvironment,
  OperationPage,
  OperationSituation,
  OperationView,
  PendingReconciliation,
  SimilarOperations,
} from '../api-types';

import type { ApiResult } from './api';
import { api, apiRaw } from './api';

export interface OperationFilter {
  from?: string;
  to?: string;
  taker?: string;
  state?: string;
  page?: number;
}

export interface CancelRequest {
  reasonCode: string;
  reason: string;
}

export interface ResolutionRequest {
  outcome: 'authorized' | 'rejected';
  evidence: string;
  accessKey?: string;
}

function query(filter: OperationFilter): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

const operationPath = (id: string) =>
  `/v1/operations/${encodeURIComponent(id)}`;
const eventPath = (id: string) => `/v1/events/${encodeURIComponent(id)}`;
const eventOperationPath = (id: string) =>
  `/v1/events/operations/${encodeURIComponent(id)}`;

export function listOperations(
  filter: OperationFilter,
): Promise<ApiResult<OperationPage>> {
  return api(
    { method: 'GET', path: `/v1/operations${query(filter)}` },
    isOperationPage,
  );
}

export function getOperation(id: string): Promise<ApiResult<OperationView>> {
  return api({ method: 'GET', path: operationPath(id) }, isOperationView);
}

export function operationSituation(
  id: string,
): Promise<ApiResult<OperationSituation>> {
  return api(
    { method: 'GET', path: `${operationPath(id)}/situation` },
    isOperationSituation,
  );
}

export function confirmRejection(
  id: string,
  evidence: string,
): Promise<ApiResult<OperationView>> {
  return api(
    {
      method: 'POST',
      path: `${operationPath(id)}/confirm-rejection`,
      body: { evidence },
    },
    isOperationView,
  );
}

export function correctRejection(
  id: string,
  evidence: string,
): Promise<ApiResult<OperationView>> {
  return api(
    {
      method: 'POST',
      path: `${operationPath(id)}/correct-rejection`,
      body: { evidence },
    },
    isOperationView,
  );
}

export function operationByIdempotencyKey(
  idempotencyKey: string,
): Promise<ApiResult<OperationView>> {
  return api(
    {
      method: 'GET',
      path: '/v1/operations/by-idempotency-key',
      idempotencyKey,
    },
    isOperationView,
  );
}

export function similarOperations(
  criteria: {
    contributorId: string;
    environment: NfseEnvironment;
    taker: string;
    amount: string;
  },
  idempotencyKey: string,
): Promise<ApiResult<SimilarOperations>> {
  return api(
    {
      method: 'GET',
      path: `/v1/operations/similar?${new URLSearchParams(criteria).toString()}`,
      idempotencyKey,
    },
    isSimilarOperations,
  );
}

export function operationAttempts(
  id: string,
): Promise<ApiResult<AttemptView[]>> {
  return api(
    { method: 'GET', path: `${operationPath(id)}/attempts` },
    listOf(isAttemptView),
  );
}

export function issueOperation(
  body: unknown,
  idempotencyKey: string,
): Promise<ApiResult<OperationView>> {
  return api(
    {
      method: 'POST',
      path: '/v1/operations/issue',
      body,
      idempotencyKey,
    },
    isOperationView,
  );
}

export function reconcileOperation(
  id: string,
): Promise<ApiResult<OperationView>> {
  return api(
    { method: 'POST', path: `${operationPath(id)}/reconcile` },
    isOperationView,
  );
}

export function resolveOperation(
  id: string,
  body: ResolutionRequest,
): Promise<ApiResult<OperationView>> {
  return api(
    { method: 'POST', path: `${operationPath(id)}/resolve`, body },
    isOperationView,
  );
}

export function transmitOperationWithCurrentCertificate(
  id: string,
  evidence: string,
): Promise<ApiResult<OperationView>> {
  return api(
    {
      method: 'POST',
      path: `${operationPath(id)}/transmit-with-current-certificate`,
      body: { evidence },
    },
    isOperationView,
  );
}

export function discardOperation(
  id: string,
  evidence: string,
): Promise<ApiResult<OperationView>> {
  return api(
    {
      method: 'POST',
      path: `${operationPath(id)}/discard`,
      body: { evidence },
    },
    isOperationView,
  );
}

export function reconcilePending(): Promise<ApiResult<PendingReconciliation>> {
  return api(
    { method: 'POST', path: '/v1/operations/reconcile-pending' },
    isPendingReconciliation,
  );
}

export function operationDocument(
  id: string,
  kind: 'danfse' | 'xml',
): ReturnType<typeof apiRaw> {
  return apiRaw({ method: 'GET', path: `${operationPath(id)}/${kind}` });
}

export function cancelOperation(
  id: string,
  body: CancelRequest,
  idempotencyKey: string,
): Promise<ApiResult<EventView>> {
  return api(
    {
      method: 'POST',
      path: `${eventOperationPath(id)}/cancel`,
      body,
      idempotencyKey,
    },
    isEventView,
  );
}

export function syncCancellation(id: string): Promise<ApiResult<EventView>> {
  return api(
    {
      method: 'POST',
      path: `${eventOperationPath(id)}/sync-cancellation`,
    },
    isEventView,
  );
}

export function getEvent(id: string): Promise<ApiResult<EventView>> {
  return api({ method: 'GET', path: eventPath(id) }, isEventView);
}

export function reconcileEvent(id: string): Promise<ApiResult<EventView>> {
  return api(
    { method: 'POST', path: `${eventPath(id)}/reconcile` },
    isEventView,
  );
}

export function discardEvent(
  id: string,
  evidence: string,
): Promise<ApiResult<EventView>> {
  return api(
    {
      method: 'POST',
      path: `${eventPath(id)}/discard`,
      body: { evidence },
    },
    isEventView,
  );
}

export function transmitEventWithCurrentCertificate(
  id: string,
): Promise<ApiResult<EventView>> {
  return api(
    {
      method: 'POST',
      path: `${eventPath(id)}/transmit-with-current-certificate`,
    },
    isEventView,
  );
}
