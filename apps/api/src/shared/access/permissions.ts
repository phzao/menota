import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '../errors/data-integrity.error';

export const PERMISSION = {
  CONFIGURE_COMPANY: 'configure_company',
  MANAGE_CERTIFICATE: 'manage_certificate',
  MANAGE_CREDENTIALS: 'manage_credentials',
  ENABLE_PRODUCTION: 'enable_production',
  BACKUP_RESTORE: 'backup_restore',
  RESOLVE_OPERATIONS: 'resolve_operations',
  ISSUE: 'issue',
  CANCEL: 'cancel',
} as const;

export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSION);

export const INTEGRATION_PERMISSIONS: readonly Permission[] = [
  PERMISSION.ISSUE,
  PERMISSION.CANCEL,
];

export const PANEL_PERMISSIONS: readonly Permission[] = ALL_PERMISSIONS;

export const API_KEY_KIND = {
  INTEGRATION: 'integration',
  PANEL: 'panel',
} as const;

export type ApiKeyKind = (typeof API_KEY_KIND)[keyof typeof API_KEY_KIND];

export const API_KEY_KINDS: readonly ApiKeyKind[] = Object.values(API_KEY_KIND);

function toPermission(value: string): Permission {
  const permission = ALL_PERMISSIONS.find((candidate) => candidate === value);
  if (!permission) {
    throw new DataIntegrityError(
      DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_PERMISSION,
    );
  }
  return permission;
}

export function toApiKeyKind(value: string): ApiKeyKind {
  const kind = API_KEY_KINDS.find((candidate) => candidate === value);
  if (!kind) {
    throw new DataIntegrityError(DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_KIND);
  }
  return kind;
}

export function effectivePermissions(
  stored: readonly string[],
  isOperator: boolean,
): Permission[] {
  const granted = new Set(stored.map(toPermission));
  if (isOperator) granted.add(PERMISSION.RESOLVE_OPERATIONS);
  return ALL_PERMISSIONS.filter((permission) => granted.has(permission));
}

export function hasPermission(
  identity: { permissions: readonly Permission[] },
  permission: Permission,
): boolean {
  return identity.permissions.includes(permission);
}
