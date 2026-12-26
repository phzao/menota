import type {
  ApiKeyListItem,
  AttemptView,
  CertificateCheck,
  EnvironmentChangeResult,
  EventView,
  IssuedApiKey,
  LocalStatus,
  OperationListItem,
  OperationPage,
  OperationSituation,
  OperationView,
  PendingReconciliation,
  RestoreSummary,
  ServiceTemplate,
  SimilarOperations,
} from './api-types';

export type Guard<T> = (value: unknown) => value is T;

type Fields = Record<string, unknown>;

export function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasText(value: Fields, ...names: string[]): boolean {
  return names.every((name) => typeof value[name] === 'string');
}

function hasNumber(value: Fields, ...names: string[]): boolean {
  return names.every((name) => typeof value[name] === 'number');
}

function hasFlag(value: Fields, ...names: string[]): boolean {
  return names.every((name) => typeof value[name] === 'boolean');
}

function hasTextOrNull(value: Fields, ...names: string[]): boolean {
  return names.every(
    (name) => value[name] === null || typeof value[name] === 'string',
  );
}

function isRecordOrNull(value: unknown): boolean {
  return value === null || isRecord(value);
}

export function listOf<T>(isItem: Guard<T>): Guard<T[]> {
  return (value): value is T[] => Array.isArray(value) && value.every(isItem);
}

export function isOperationView(value: unknown): value is OperationView {
  return (
    isRecord(value) &&
    hasText(value, 'id', 'state', 'dpsId', 'environment', 'updatedAt') &&
    hasTextOrNull(
      value,
      'accessKey',
      'nfseNumber',
      'governmentCode',
      'discardReason',
      'replacesOperationId',
      'signingCertificateDigest',
    ) &&
    isRecord(value.summary) &&
    isRecordOrNull(value.cancellation)
  );
}

function isOperationListItem(value: unknown): value is OperationListItem {
  return isOperationView(value) && 'status' in value;
}

export function isOperationPage(value: unknown): value is OperationPage {
  return (
    isRecord(value) &&
    hasNumber(value, 'page', 'pageSize', 'total') &&
    listOf(isOperationListItem)(value.items)
  );
}

export function isSimilarOperations(
  value: unknown,
): value is SimilarOperations {
  return (
    isRecord(value) &&
    hasNumber(value, 'windowHours') &&
    listOf(isOperationListItem)(value.items)
  );
}

export function isOperationSituation(
  value: unknown,
): value is OperationSituation {
  return (
    isRecord(value) &&
    hasTextOrNull(value, 'manualRejection') &&
    Array.isArray(value.substitutionGroups) &&
    value.substitutionGroups.every(
      (group) =>
        isRecord(group) &&
        hasText(group, 'originalOperationId', 'status') &&
        Array.isArray(group.substitutions),
    )
  );
}

export function isAttemptView(value: unknown): value is AttemptView {
  return (
    isRecord(value) &&
    hasNumber(value, 'attemptNumber') &&
    hasText(value, 'startedAt')
  );
}

export function isEventView(value: unknown): value is EventView {
  return (
    isRecord(value) &&
    hasText(value, 'id', 'operationId', 'state', 'updatedAt') &&
    hasTextOrNull(value, 'signingCertificateDigest', 'discardReason')
  );
}

export function isPendingReconciliation(
  value: unknown,
): value is PendingReconciliation {
  return (
    isRecord(value) &&
    listOf(isOperationView)(value.operations) &&
    listOf(isEventView)(value.events) &&
    isRecord(value.skipped) &&
    hasTextOrNull(value, 'interruptedBy')
  );
}

export function isLocalStatus(value: unknown): value is LocalStatus {
  if (!isRecord(value)) return false;
  const { settings, clock, productionChecklist: checklist, backup } = value;
  return (
    isRecord(settings) &&
    hasText(settings, 'mode', 'environment', 'dpsSeries') &&
    hasTextOrNull(settings, 'contributorId') &&
    isRecordOrNull(settings.issuer) &&
    isRecordOrNull(settings.certificate) &&
    isRecord(settings.production) &&
    isRecord(clock) &&
    hasText(clock, 'status') &&
    isRecord(checklist) &&
    hasFlag(checklist, 'ready') &&
    isRecord(checklist.conditions) &&
    Array.isArray(checklist.missing) &&
    isRecord(backup) &&
    hasTextOrNull(backup, 'lastManualBackupAt') &&
    hasTextOrNull(value, 'certificateProblem') &&
    isRecordOrNull(value.revocation) &&
    isRecordOrNull(value.restore)
  );
}

export function isEnvironmentChange(
  value: unknown,
): value is EnvironmentChangeResult {
  if (!isLocalStatus(value) || !('pendingTransmissions' in value)) return false;
  const pending = value.pendingTransmissions;
  return (
    pending === null ||
    (isRecord(pending) && hasNumber(pending, 'issuances', 'events'))
  );
}

export function isRestoreSummary(value: unknown): value is RestoreSummary {
  return (
    isRecord(value) &&
    hasText(value, 'backupCreatedAt') &&
    hasNumber(value, 'normalizedOperations', 'normalizedEvents') &&
    hasFlag(value, 'certificateMissing', 'restartScheduled')
  );
}

export function isServiceTemplate(value: unknown): value is ServiceTemplate {
  return (
    isRecord(value) &&
    hasText(value, 'id', 'name', 'description', 'issTaxation', 'updatedAt') &&
    hasFlag(value, 'active')
  );
}

export function isApiKeyListItem(value: unknown): value is ApiKeyListItem {
  return (
    isRecord(value) &&
    hasText(value, 'keyId', 'createdAt') &&
    hasTextOrNull(value, 'revokedAt') &&
    hasFlag(value, 'isOperator') &&
    Array.isArray(value.permissions)
  );
}

export function hasApiKey(value: unknown): value is { apiKey: string } {
  return isRecord(value) && hasText(value, 'apiKey');
}

export function isIssuedApiKey(value: unknown): value is IssuedApiKey {
  return hasApiKey(value) && 'profile' in value;
}

export function isCertificateCheck(value: unknown): value is CertificateCheck {
  return (
    isRecord(value) &&
    hasTextOrNull(value, 'certificateProblem') &&
    isRecordOrNull(value.sefin) &&
    isRecordOrNull(value.revocation)
  );
}
