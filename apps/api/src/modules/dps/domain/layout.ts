import { basename, dirname, join } from 'node:path';

import type { NfseEnvironment } from '@config/app-config';

export const LEGACY_LAYOUT_PROFILE = 'nt004-prod-20260209';
export const RESTRICTED_LAYOUT_PROFILE = 'nt004-restricted-20261124';
export const RESTRICTED_102_LAYOUT_PROFILE = 'nt004-restricted-20261208';
export const PRODUCTION_102_LAYOUT_PROFILE = 'nt009-prod-20261208';

export type LayoutProfile =
  | typeof LEGACY_LAYOUT_PROFILE
  | typeof RESTRICTED_LAYOUT_PROFILE
  | typeof RESTRICTED_102_LAYOUT_PROFILE
  | typeof PRODUCTION_102_LAYOUT_PROFILE;

export const LAYOUT_VERSION = {
  V1_01: '1.01',
  V1_02: '1.02',
} as const;

export type LayoutVersion =
  (typeof LAYOUT_VERSION)[keyof typeof LAYOUT_VERSION];

export const MAX_DPS_XML_BYTES = 1048576;

const PROFILE_VERSION: Record<LayoutProfile, LayoutVersion> = {
  [LEGACY_LAYOUT_PROFILE]: LAYOUT_VERSION.V1_01,
  [RESTRICTED_LAYOUT_PROFILE]: LAYOUT_VERSION.V1_01,
  [RESTRICTED_102_LAYOUT_PROFILE]: LAYOUT_VERSION.V1_02,
  [PRODUCTION_102_LAYOUT_PROFILE]: LAYOUT_VERSION.V1_02,
};

const LAYOUT_PROFILES = Object.keys(PROFILE_VERSION);

function isLayoutProfile(value: string): value is LayoutProfile {
  return LAYOUT_PROFILES.includes(value);
}

export function dpsSchemaFileName(version: LayoutVersion): string {
  return `DPS_v${version}.xsd`;
}

export function eventSchemaFileName(version: LayoutVersion): string {
  return `pedRegEvento_v${version}.xsd`;
}

export function layoutVersion(profile: LayoutProfile): LayoutVersion {
  return PROFILE_VERSION[profile];
}

export function usesNt009Groups(profile: LayoutProfile): boolean {
  return profile !== LEGACY_LAYOUT_PROFILE;
}

// The February schema limits TSCNPJ to digits.
export function acceptsCnpjWithLetters(profile: LayoutProfile): boolean {
  return profile !== LEGACY_LAYOUT_PROFILE;
}

export function layoutForSchemaPath(schemaPath: string): LayoutProfile | null {
  const profile = basename(dirname(schemaPath));
  if (!isLayoutProfile(profile)) return null;

  const expectedFile = dpsSchemaFileName(layoutVersion(profile));
  return basename(schemaPath) === expectedFile ? profile : null;
}

export const CURRENT_LAYOUT_BY_ENVIRONMENT: Readonly<
  Record<NfseEnvironment, LayoutProfile>
> = {
  restricted: RESTRICTED_102_LAYOUT_PROFILE,
  production: PRODUCTION_102_LAYOUT_PROFILE,
};

export function schemaPathForEnvironment(
  schemasDirectory: string,
  environment: NfseEnvironment,
): string {
  const profile = CURRENT_LAYOUT_BY_ENVIRONMENT[environment];
  return join(
    schemasDirectory,
    profile,
    dpsSchemaFileName(layoutVersion(profile)),
  );
}
