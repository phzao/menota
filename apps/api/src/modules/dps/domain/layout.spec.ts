import {
  acceptsCnpjWithLetters,
  layoutForSchemaPath,
  layoutVersion,
  LEGACY_LAYOUT_PROFILE,
  PRODUCTION_102_LAYOUT_PROFILE,
  RESTRICTED_102_LAYOUT_PROFILE,
  RESTRICTED_LAYOUT_PROFILE,
} from './layout';

describe('acceptsCnpjWithLetters', () => {
  it('refuses letters only on the February schema', () => {
    expect(acceptsCnpjWithLetters(LEGACY_LAYOUT_PROFILE)).toBe(false);
    for (const profile of [
      RESTRICTED_LAYOUT_PROFILE,
      RESTRICTED_102_LAYOUT_PROFILE,
      PRODUCTION_102_LAYOUT_PROFILE,
    ] as const) {
      expect(acceptsCnpjWithLetters(profile)).toBe(true);
    }
  });
});

describe('layoutForSchemaPath', () => {
  it('detects the legacy official schema profile', () => {
    expect(
      layoutForSchemaPath('/schemas/nt004-prod-20260209/DPS_v1.01.xsd'),
    ).toBe(LEGACY_LAYOUT_PROFILE);
  });

  it('detects the November restricted schema profile', () => {
    expect(
      layoutForSchemaPath('/schemas/nt004-restricted-20261124/DPS_v1.01.xsd'),
    ).toBe(RESTRICTED_LAYOUT_PROFILE);
  });

  it('detects the December restricted v1.02 official schema profile', () => {
    expect(
      layoutForSchemaPath('/schemas/nt004-restricted-20261208/DPS_v1.02.xsd'),
    ).toBe(RESTRICTED_102_LAYOUT_PROFILE);
    expect(layoutVersion(RESTRICTED_102_LAYOUT_PROFILE)).toBe('1.02');
    expect(layoutVersion(RESTRICTED_LAYOUT_PROFILE)).toBe('1.01');
    expect(layoutVersion(LEGACY_LAYOUT_PROFILE)).toBe('1.01');
  });

  it('detects the official production v1.02 schema profile', () => {
    expect(
      layoutForSchemaPath('/schemas/nt009-prod-20261208/DPS_v1.02.xsd'),
    ).toBe(PRODUCTION_102_LAYOUT_PROFILE);
    expect(layoutVersion(PRODUCTION_102_LAYOUT_PROFILE)).toBe('1.02');
  });

  it('rejects a profile with the wrong DPS schema version', () => {
    expect(
      layoutForSchemaPath('/schemas/nt004-restricted-20261208/DPS_v1.01.xsd'),
    ).toBeNull();
  });

  it('rejects unrecognized schema profiles', () => {
    expect(layoutForSchemaPath('/tmp/DPS_v1.01.xsd')).toBeNull();
  });
});
