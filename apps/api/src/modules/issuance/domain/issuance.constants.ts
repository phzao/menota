import type { ValidationDetail } from '@shared/errors/validation-details';

export const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9_.:-]{1,128}$/;

export const MAX_DPS_NUMBER = 999_999_999_999_999n;
export const MAX_AUTHORIZED_BASE64_LENGTH = 2_097_152;
export const MAX_AUTHORIZED_XML_BYTES = 1_048_576;

const SERIES_NOT_CONFIGURED = 'series_not_configured';

export const SERIES_NOT_CONFIGURED_DETAILS: ValidationDetail[] = [
  {
    path: 'series',
    code: SERIES_NOT_CONFIGURED,
    message: SERIES_NOT_CONFIGURED,
  },
];

export const RESOLUTION_EVIDENCE_MIN_LENGTH = 10;
export const RESOLUTION_EVIDENCE_MAX_LENGTH = 2000;

export const SIMILAR_ISSUANCE_WINDOW_HOURS = 24;
export const SIMILAR_ISSUANCE_LIMIT = 5;
