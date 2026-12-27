import {
  isReadinessError,
  readinessDetails,
} from '@shared/settings/nfse-settings.port';

import type { KeyIdentity } from '@modules/access/domain/access.types';
import type { DpsErrorCode } from '@modules/dps/domain/dps.types';
import { DPS_ERROR, DpsError } from '@modules/dps/domain/dps.types';

import type { IssuanceOperation } from '../domain/issuance.types';
import { ISSUANCE_ERROR, IssuanceError } from '../domain/issuance.types';

const ENVIRONMENT_DPS_ERRORS: ReadonlySet<DpsErrorCode> = new Set([
  DPS_ERROR.SCHEMA_UNAVAILABLE,
  DPS_ERROR.TOOL_UNAVAILABLE,
]);

export function readinessFailure(error: unknown): unknown {
  return isReadinessError(error)
    ? new IssuanceError(ISSUANCE_ERROR.NOT_READY, readinessDetails(error))
    : error;
}

export function preparationFailure(error: unknown): unknown {
  if (!(error instanceof DpsError)) return readinessFailure(error);

  return ENVIRONMENT_DPS_ERRORS.has(error.code)
    ? new IssuanceError(ISSUANCE_ERROR.NOT_READY)
    : new IssuanceError(ISSUANCE_ERROR.DOCUMENT_INVALID);
}

export function idempotencyConflict(
  operation: IssuanceOperation,
  identity: KeyIdentity,
): IssuanceError {
  const accessible = identity.contributorIds.includes(operation.contributorId);
  return new IssuanceError(
    ISSUANCE_ERROR.IDEMPOTENCY_CONFLICT,
    undefined,
    accessible ? operation.id : null,
  );
}
