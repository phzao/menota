import type { NfseEnvironment } from '@config/app-config';

export const ENVIRONMENT_CODE = {
  production: '1',
  restricted: '2',
} as const satisfies Record<NfseEnvironment, string>;

export const DPS_ID_PREFIX = 'DPS';

const ACCESS_KEY_BODY = '[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]';

export const NFSE_ACCESS_KEY_PATTERN = new RegExp(`^${ACCESS_KEY_BODY}$`);

export const AUTHORIZED_NFSE_ID_PREFIX = 'NFS';

export const AUTHORIZED_NFSE_ID_PATTERN = new RegExp(
  `^${AUTHORIZED_NFSE_ID_PREFIX}${ACCESS_KEY_BODY}$`,
);

export const GOVERNMENT_CODE = {
  UNCATALOGUED_ERROR: 'E999',
  SCHEMA_VALIDATION_FAILED: 'E1235',
  EMISSION_AFTER_PROCESSING: 'E0008',
  ME_EPP_TOTAL_TAX_INDICATOR: 'E0712',
  DPS_NOT_FOUND: 'E2404',
} as const;

export const RULE_REJECTION_CODES: ReadonlySet<string> = new Set([
  GOVERNMENT_CODE.SCHEMA_VALIDATION_FAILED,
  GOVERNMENT_CODE.EMISSION_AFTER_PROCESSING,
  GOVERNMENT_CODE.ME_EPP_TOTAL_TAX_INDICATOR,
]);

export function isRuleRejectionCode(code: string | null): boolean {
  return code !== null && RULE_REJECTION_CODES.has(code);
}

export function dpsIdForPath(dpsId: string): string {
  return dpsId.startsWith(DPS_ID_PREFIX)
    ? dpsId.slice(DPS_ID_PREFIX.length)
    : dpsId;
}

export const CANCELLATION_EVENT_TYPE = '101101';
export const ACCEPTED_EVENT_STATE = 'accepted';

export const PENDING_EVENT_STATES = [
  'pending',
  'signed',
  'submitting',
  'uncertain',
  'needs_attention',
] as const;
