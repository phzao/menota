import { DomainError } from './domain-error';

export const DATA_INTEGRITY_ERROR = {
  UNKNOWN_PERSISTED_STATE: 'unknown_persisted_state',
  UNKNOWN_PERSISTED_ENVIRONMENT: 'unknown_persisted_environment',
  UNKNOWN_PERSISTED_DISCARD_REASON: 'unknown_persisted_discard_reason',
  UNKNOWN_PERSISTED_PERMISSION: 'unknown_persisted_permission',
  UNKNOWN_PERSISTED_KIND: 'unknown_persisted_kind',
  INVALID_STORED_SETTINGS: 'invalid_stored_settings',
  UNKNOWN_PERSISTED_TEMPLATE_CODE: 'unknown_persisted_template_code',
} as const;

export type DataIntegrityErrorCode =
  (typeof DATA_INTEGRITY_ERROR)[keyof typeof DATA_INTEGRITY_ERROR];

export class DataIntegrityError extends DomainError<DataIntegrityErrorCode> {
  constructor(code: DataIntegrityErrorCode) {
    super(code);
  }
}
