import type { AppMode } from '@config/app-config';
import { APP_MODE } from '@config/app-config';

import type { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import type { IssuerDocumentChange } from './settings.types';
import {
  ISSUER_DOCUMENT_CHANGE,
  SETTINGS_MANAGEMENT_ERROR,
  SettingsManagementError,
} from './settings.types';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const BASE64_BLOCK = 4;

export function issuerDocumentChange(
  current: IssuerProfile | null,
  next: IssuerProfile,
): IssuerDocumentChange {
  if (!current) return ISSUER_DOCUMENT_CHANGE.FIRST;
  const same =
    current.document.type === next.document.type &&
    current.document.value === next.document.value;
  return same ? ISSUER_DOCUMENT_CHANGE.SAME : ISSUER_DOCUMENT_CHANGE.CHANGED;
}

export function isDocumentChangeLocked(
  change: IssuerDocumentChange,
  hasFiscalActivity: boolean,
): boolean {
  return change === ISSUER_DOCUMENT_CHANGE.CHANGED && hasFiscalActivity;
}

export function clearsCertificate(change: IssuerDocumentChange): boolean {
  return change === ISSUER_DOCUMENT_CHANGE.CHANGED;
}

export function decodeBase64(value: string): Buffer | null {
  const compact = value.replace(/\s+/g, '');
  if (compact.length % BASE64_BLOCK !== 0 || !BASE64.test(compact)) {
    return null;
  }
  return Buffer.from(compact, 'base64');
}

export function assertLocalMode(mode: AppMode): void {
  if (mode !== APP_MODE.LOCAL) {
    throw new SettingsManagementError(
      SETTINGS_MANAGEMENT_ERROR.MANAGED_BY_ENVIRONMENT,
    );
  }
}
