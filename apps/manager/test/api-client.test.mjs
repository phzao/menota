import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isEnvironmentChange,
  isLocalStatus,
  isOperationView,
  isPendingReconciliation,
  isRestoreSummary,
  listOf,
} from '../lib/api-guards.ts';
import {
  credentialFailure,
  dataResult,
  emptyResult,
  safeErrorLabel,
  transportFailure,
} from '../lib/api-result.ts';
import { pendingCheckWarning } from '../lib/messages.ts';

const operation = {
  id: 'op-1',
  state: 'authorized',
  dpsId: 'DPS1',
  layout: 'nt009',
  replacesOperationId: null,
  accessKey: null,
  category: null,
  governmentCode: null,
  reconciliationCount: 0,
  discardReason: null,
  environment: 'restricted',
  nfseNumber: null,
  signingCertificateDigest: null,
  summary: {},
  cancellation: null,
  updatedAt: '2026-12-25T13:05:09.123Z',
};

const status = {
  settings: {
    mode: 'local',
    environment: 'restricted',
    issuer: null,
    contributorId: null,
    dpsSeries: '1',
    certificate: null,
    production: { enabled: false, enabledAt: null },
  },
  certificateProblem: null,
  revocation: null,
  clock: { status: 'ok' },
  productionSefinCheckedAt: null,
  productionChecklist: { ready: false, conditions: {}, missing: [] },
  backup: { lastManualBackupAt: null },
  restore: null,
};

const summary = {
  backupCreatedAt: '2026-12-25T13:05:09.123Z',
  normalizedOperations: 0,
  normalizedEvents: 0,
  certificateMissing: false,
  restartScheduled: true,
};

const unexpected = {
  ok: false,
  status: 200,
  error: 'unexpected_response',
  details: [],
};

test('a response with the expected structure is accepted', async () => {
  assert.deepEqual(
    await dataResult(Response.json(operation), isOperationView),
    { ok: true, data: operation },
  );
  assert.equal(isLocalStatus(status), true);
  assert.equal(isRestoreSummary(summary), true);
  assert.equal(
    isEnvironmentChange({ ...status, pendingTransmissions: null }),
    true,
  );
  assert.equal(listOf(isOperationView)([]), true);
});

test('null, incomplete or malformed answers are never data', async () => {
  for (const response of [
    Response.json(null),
    Response.json({ id: 'op-1' }),
    Response.json([operation]),
    new Response('<html>'),
  ]) {
    assert.deepEqual(await dataResult(response, isOperationView), unexpected);
  }
  for (const value of [null, {}, { ...status, settings: null }]) {
    assert.equal(isLocalStatus(value), false);
  }
  assert.equal(isEnvironmentChange(status), false);
  assert.equal(isRestoreSummary({ ...summary, normalizedEvents: '0' }), false);
  assert.equal(isPendingReconciliation({ operations: [], events: [] }), false);
});

test('an empty answer is success only where no content is expected', async () => {
  const empty = () => new Response(null, { status: 204 });

  assert.deepEqual(await emptyResult(empty()), { ok: true, data: undefined });
  assert.deepEqual(await dataResult(empty(), isOperationView), {
    ...unexpected,
    status: 204,
  });
});

test('API errors keep the code and drop malformed details', async () => {
  const body = {
    error: 'not_ready',
    details: [{ path: 'readiness', code: 'settings_busy' }, 'text'],
    operationId: 'not-an-id',
  };

  assert.deepEqual(await emptyResult(Response.json(body, { status: 503 })), {
    ok: false,
    status: 503,
    error: 'not_ready',
    details: [{ path: 'readiness', code: 'settings_busy' }],
  });
});

test('missing and unreadable credentials are different failures', () => {
  assert.equal(
    credentialFailure(Object.assign(new Error(), { code: 'ENOENT' })),
    'panel_credential_unavailable',
  );
  assert.equal(
    credentialFailure(Object.assign(new Error(), { code: 'EACCES' })),
    'panel_credential_unreadable',
  );
});

test('a timeout is not reported as an unreachable API', () => {
  const refused = new TypeError('fetch failed', {
    cause: { code: 'ECONNREFUSED' },
  });
  const slow = new TypeError('fetch failed', {
    cause: { code: 'UND_ERR_HEADERS_TIMEOUT' },
  });

  assert.equal(transportFailure(refused), 'api_unreachable');
  assert.equal(transportFailure(slow), 'api_timeout');
  assert.equal(
    transportFailure(new DOMException('late', 'TimeoutError')),
    'api_timeout',
  );
});

test('logs carry only the class and the code of an error', () => {
  const error = Object.assign(new Error('Bearer nfse_secret'), {
    code: 'EACCES',
  });
  assert.equal(safeErrorLabel(error), 'Error/EACCES');
  assert.equal(safeErrorLabel(new Error('Bearer nfse_secret')), 'Error');
});

test('the pending check warns only when something was not consulted', () => {
  assert.equal(pendingCheckWarning(null, {}), null);
  assert.match(pendingCheckWarning(null, { not_found: 1 }), /^1 pendência /);
  assert.match(
    pendingCheckWarning(null, { not_found: 1, invalid_transition: 2 }),
    /^3 pendências /,
  );
  assert.match(
    pendingCheckWarning('certificate_expired', {}),
    /Motivo: O certificado está vencido/,
  );
  assert.doesNotMatch(pendingCheckWarning('network_error', {}), /Motivo/);
});
