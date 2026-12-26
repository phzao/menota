import { loadAppConfig } from './env.validation';

const valid = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  NFSE_API_KEY_SECRETS: JSON.stringify({ v1: 'x'.repeat(32) }),
  NFSE_ACTIVE_KEY_VERSION: 'v1',
};

describe('loadAppConfig', () => {
  it('rejects invalid ports', () => {
    expect(() => loadAppConfig({ ...valid, API_PORT: 'invalid' })).toThrow();
  });

  it('requires an explicit CORS allowlist in production', () => {
    expect(() => loadAppConfig({ ...valid, NODE_ENV: 'production' })).toThrow();
  });

  it('defaults to the government restricted environment', () => {
    const config = loadAppConfig(valid);

    expect(config.nfse.environment).toBe('restricted');
    expect(config.nfse.sefinBaseUrl.hostname).toBe(
      'sefin.producaorestrita.nfse.gov.br',
    );
    expect(config.nfse.parametersBaseUrl.href).toBe(
      'https://adn.producaorestrita.nfse.gov.br/parametrizacao/',
    );
  });

  it('uses the production parametrizacao endpoint', () => {
    const config = loadAppConfig({ ...valid, NFSE_ENVIRONMENT: 'production' });

    expect(config.nfse.parametersBaseUrl.href).toBe(
      'https://adn.nfse.gov.br/parametrizacao/',
    );
  });

  it('allows booting without a certificate', () => {
    expect(loadAppConfig(valid).nfse.certificate).toBeNull();
  });

  it('requires certificate path and password together', () => {
    expect(() =>
      loadAppConfig({ ...valid, NFSE_CERTIFICATE_PATH: '/private/a1.pfx' }),
    ).toThrow();
  });

  it('rejects a base URL on an unrelated host', () => {
    expect(() =>
      loadAppConfig({
        ...valid,
        NFSE_SEFIN_BASE_URL: 'https://attacker.example/',
      }),
    ).toThrow();
  });

  it('rejects a restricted host for the production environment', () => {
    expect(() =>
      loadAppConfig({
        ...valid,
        NFSE_ENVIRONMENT: 'production',
        NFSE_SEFIN_BASE_URL: 'https://sefin.producaorestrita.nfse.gov.br/',
      }),
    ).toThrow();
  });

  it('rejects API key secrets that are too short', () => {
    expect(() =>
      loadAppConfig({
        ...valid,
        NFSE_API_KEY_SECRETS: JSON.stringify({ v1: 'short' }),
      }),
    ).toThrow();
  });

  it('requires the active key version to exist', () => {
    expect(() =>
      loadAppConfig({ ...valid, NFSE_ACTIVE_KEY_VERSION: 'v2' }),
    ).toThrow();
  });

  it('rejects malformed API key secrets', () => {
    expect(() =>
      loadAppConfig({ ...valid, NFSE_API_KEY_SECRETS: '{not json' }),
    ).toThrow();
  });
});

describe('production issuance safeguards', () => {
  const production = {
    ...valid,
    NODE_ENV: 'production',
    CORS_ORIGINS: 'https://manager.example.com',
    NFSE_ENVIRONMENT: 'production',
    NFSE_CERTIFICATE_PATH: '/private/certificate.pfx',
    NFSE_CERTIFICATE_PASSWORD: 'certificate-password',
    NFSE_ISSUER_DOCUMENT: '12345678000195',
    NFSE_ISSUER_MUNICIPALITY_CODE: '4205407',
    NFSE_ISSUER_SIMPLE_NATIONAL_OPTION: '3',
    NFSE_ISSUER_SPECIAL_REGIME: '0',
    NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME: '1',
    NFSE_DPS_XSD_PATH: '/schemas/nt009-prod-20261208/DPS_v1.02.xsd',
  };

  it('keeps production issuance disabled by default', () => {
    expect(loadAppConfig(production).nfse.productionIssuanceEnabled).toBe(
      false,
    );
  });

  it('uses the v2 endpoint for the production v1.02 schema', () => {
    expect(loadAppConfig(production).nfse.sefinBaseUrl.href).toBe(
      'https://sefin.nfse.gov.br/v2/',
    );
  });

  it('rejects the v1.01 schema for production issuance', () => {
    expect(() =>
      loadAppConfig({
        ...production,
        NFSE_DPS_XSD_PATH: '/schemas/nt004-prod-20260209/DPS_v1.01.xsd',
        NFSE_PRODUCTION_ISSUANCE_ENABLED: 'true',
      }),
    ).toThrow();
  });

  it('rejects overriding production SEFIN with the v1.01 endpoint', () => {
    expect(() =>
      loadAppConfig({
        ...production,
        NFSE_SEFIN_BASE_URL: 'https://sefin.nfse.gov.br/SefinNacional/',
      }),
    ).toThrow();
  });

  it('rejects an issuance flag on a development process', () => {
    expect(() =>
      loadAppConfig({
        ...production,
        NODE_ENV: 'development',
        NFSE_PRODUCTION_ISSUANCE_ENABLED: 'true',
      }),
    ).toThrow();
  });

  it('rejects an issuance flag targeting homologation', () => {
    expect(() =>
      loadAppConfig({
        ...production,
        NFSE_ENVIRONMENT: 'restricted',
        NFSE_PRODUCTION_ISSUANCE_ENABLED: 'true',
      }),
    ).toThrow();
  });

  it('rejects enabling issuance without the certificate configuration', () => {
    expect(() =>
      loadAppConfig({
        ...production,
        NFSE_CERTIFICATE_PATH: '',
        NFSE_PRODUCTION_ISSUANCE_ENABLED: 'true',
      }),
    ).toThrow();
  });

  it('rejects enabling issuance without the expected contributor identity', () => {
    expect(() =>
      loadAppConfig({
        ...production,
        NFSE_ISSUER_DOCUMENT: '',
        NFSE_PRODUCTION_ISSUANCE_ENABLED: 'true',
      }),
    ).toThrow();
  });

  it('rejects enabling issuance without the configured official schema', () => {
    expect(() =>
      loadAppConfig({
        ...production,
        NFSE_DPS_XSD_PATH: '',
        NFSE_PRODUCTION_ISSUANCE_ENABLED: 'true',
      }),
    ).toThrow();
  });

  it('permits explicitly configured production issuance', () => {
    expect(
      loadAppConfig({
        ...production,
        NFSE_PRODUCTION_ISSUANCE_ENABLED: 'true',
      }).nfse.productionIssuanceEnabled,
    ).toBe(true);
  });
});

describe('issuer environment', () => {
  const base = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    NFSE_API_KEY_SECRETS: JSON.stringify({ v1: 'x'.repeat(32) }),
    NFSE_ACTIVE_KEY_VERSION: 'v1',
    NFSE_ISSUER_DOCUMENT: '12345678000195',
    NFSE_ISSUER_MUNICIPALITY_CODE: '4205407',
    NFSE_ISSUER_SIMPLE_NATIONAL_OPTION: '3',
    NFSE_ISSUER_SPECIAL_REGIME: '0',
    NFSE_ISSUER_SIMPLE_NATIONAL_TAX_REGIME: '1',
  };
  it('loads a configured issuer', () => {
    expect(loadAppConfig(base).nfse.issuer?.document.value).toBe(
      '12345678000195',
    );
  });
  it('rejects an obsolete expected CNPJ variable', () => {
    expect(() =>
      loadAppConfig({ ...base, NFSE_EXPECTED_CNPJ: '12345678000195' }),
    ).toThrow();
  });
  it('rejects incomplete profiles when a certificate is set', () => {
    expect(() =>
      loadAppConfig({
        ...base,
        NFSE_ISSUER_DOCUMENT: '',
        NFSE_CERTIFICATE_PATH: '/tmp/a1.pfx',
        NFSE_CERTIFICATE_PASSWORD: 'test',
      }),
    ).toThrow();
  });
});

describe('local mode', () => {
  const localSecrets = {
    version: 1 as const,
    apiKeySecrets: { v1: 'l'.repeat(43) },
    activeKeyVersion: 'v1',
    encryptionKey: Buffer.alloc(32, 7).toString('base64url'),
  };
  const local = {
    ME_NOTA_MODE: 'local',
    DATABASE_URL: 'postgresql://user:pass@postgres:5432/db',
  };

  it('defaults to server mode', () => {
    expect(loadAppConfig(valid)).toMatchObject({ mode: 'server', local: null });
  });

  it('takes API key secrets and the encryption key from the secrets volume', () => {
    const config = loadAppConfig(local, localSecrets);

    expect(config.mode).toBe('local');
    expect(config.apiKeys).toEqual({
      secrets: localSecrets.apiKeySecrets,
      activeVersion: 'v1',
    });
    expect(config.local?.encryptionKey).toEqual(Buffer.alloc(32, 7));
    expect(config.local?.secretsDirectory).toBe('/var/lib/me-nota/secrets');
  });

  it('refuses server-only variables', () => {
    expect(() =>
      loadAppConfig(
        { ...local, NFSE_CERTIFICATE_PATH: '/private/cert.pfx' },
        localSecrets,
      ),
    ).toThrow('NFSE_CERTIFICATE_PATH');
  });

  it('requires the secrets volume to be loaded', () => {
    expect(() => loadAppConfig(local)).toThrow('secrets volume');
  });

  it('rejects an unknown mode', () => {
    expect(() => loadAppConfig({ ...valid, ME_NOTA_MODE: 'cloud' })).toThrow(
      'ME_NOTA_MODE',
    );
  });

  it('still requires API key secrets in server mode', () => {
    expect(() => loadAppConfig({ DATABASE_URL: valid.DATABASE_URL })).toThrow(
      'secrets:generate',
    );
  });
});
