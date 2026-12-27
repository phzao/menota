import { loadAppConfig } from '@config/env.validation';

import type { CertificateMaterial } from '@shared/certificate/certificate.port';
import { CertificateError } from '@shared/certificate/certificate.port';
import type {
  MtlsClient,
  MtlsRequest,
  MtlsResponse,
} from '@shared/sefin/mtls-client.port';
import { TransportError } from '@shared/sefin/mtls-client.port';
import type {
  NfseConfiguration,
  NfseSettingsProvider,
  NfseSnapshot,
} from '@shared/settings/nfse-settings.port';

import { ConnectivityService } from './connectivity.service';

const config = loadAppConfig({
  DATABASE_URL: 'postgresql://unused',
  NFSE_API_KEY_SECRETS: JSON.stringify({ v1: 'x'.repeat(32) }),
  NFSE_ACTIVE_KEY_VERSION: 'v1',
});

class FakeMtlsClient implements MtlsClient {
  readonly requests: MtlsRequest[] = [];

  constructor(private readonly outcome: number | Error | MtlsResponse) {}

  async send(request: MtlsRequest): Promise<MtlsResponse> {
    this.requests.push(request);
    if (this.outcome instanceof Error) throw this.outcome;
    if (typeof this.outcome !== 'number') return this.outcome;
    return {
      status: this.outcome,
      body: Buffer.alloc(0),
      governmentRequestId: null,
    };
  }
}

const CREDENTIAL: CertificateMaterial = {
  pfx: Buffer.from('synthetic'),
  passphrase: 'synthetic',
  privateKeyPem: 'synthetic',
  certificatePem: 'synthetic',
  expiresAt: new Date(Date.now() + 86_400_000),
  digest: 'synthetic',
};

class FakeSettings implements NfseSettingsProvider {
  constructor(private readonly failure: CertificateError | null) {}

  async configuration(): Promise<NfseConfiguration> {
    return {
      environment: config.nfse.environment,
      productionIssuanceEnabled: false,
      dpsSchemaPath: null,
      dpsSeries: null,
      configurationRevision: null,
    };
  }

  async snapshotFor(): Promise<NfseSnapshot> {
    return this.snapshot();
  }

  async credential(): Promise<CertificateMaterial> {
    if (this.failure) throw this.failure;
    return CREDENTIAL;
  }

  async snapshot(): Promise<NfseSnapshot> {
    throw new Error('Connectivity never needs a snapshot');
  }
}

function createService(outcome: number | Error | MtlsResponse): {
  service: ConnectivityService;
  client: FakeMtlsClient;
} {
  const failure = outcome instanceof CertificateError ? outcome : null;
  const client = new FakeMtlsClient(outcome);
  return {
    service: new ConnectivityService(client, new FakeSettings(failure)),
    client,
  };
}

describe('ConnectivityService', () => {
  it('rejects invalid DPS IDs locally, without connecting', async () => {
    const { service, client } = createService(200);

    const result = await service.probeSefin('wrong');

    expect(result.diagnostic).toBe('configuration_error');
    expect(client.requests).toHaveLength(0);
  });

  it.each([200, 404])(
    'does not infer issuance authorization from HTTP %i',
    async (code) => {
      const { service } = createService(code);

      const result = await service.probeSefin(`DPS${'0'.repeat(42)}`);

      expect(result.diagnostic).toBe('authenticated_response');
      expect(result.issuanceAuthorized).toBe(false);
    },
  );

  it('uses GET to inspect the SEFIN response', async () => {
    const { service, client } = createService(400);

    await service.probeSefin(`DPS${'0'.repeat(42)}`);

    expect(client.requests).toEqual([
      {
        environment: config.nfse.environment,
        credential: CREDENTIAL,
        service: 'sefin',
        method: 'GET',
        path: `dps/${'0'.repeat(42)}`,
      },
    ]);
  });

  it('accepts a numeric DPS ID and sends its 42 digits', async () => {
    const { service, client } = createService(404);

    await service.probeSefin('0'.repeat(42));

    expect(client.requests).toEqual([
      {
        environment: config.nfse.environment,
        credential: CREDENTIAL,
        service: 'sefin',
        method: 'GET',
        path: `dps/${'0'.repeat(42)}`,
      },
    ]);
  });

  it('returns bounded government error details for failed SEFIN requests', async () => {
    const { service } = createService({
      status: 400,
      body: Buffer.from(
        JSON.stringify({
          erros: [{ codigo: 'E001', descricao: 'DPS inexistente' }],
        }),
      ),
      governmentRequestId: null,
    });

    const result = await service.probeSefin(`DPS${'0'.repeat(42)}`);

    expect(result.diagnostic).toBe('request_rejected');
    expect(result.governmentError).toEqual({
      code: 'E001',
      message: 'DPS inexistente',
    });
    expect(result.issuanceAuthorized).toBe(false);
    expect(result.governmentResponse).toEqual({
      format: 'json',
      bytes: Buffer.byteLength(
        JSON.stringify({
          erros: [{ codigo: 'E001', descricao: 'DPS inexistente' }],
        }),
      ),
      fields: ['erros'],
    });
  });

  it('reads the singular erro field returned by SEFIN', async () => {
    const { service } = createService({
      status: 400,
      body: Buffer.from(
        JSON.stringify({
          tipoAmbiente: 2,
          dataHoraProcessamento: '2026-12-12T12:00:00',
          erro: { codigo: 'E002', mensagem: 'Identificador de DPS inválido' },
        }),
      ),
      governmentRequestId: null,
    });

    const result = await service.probeSefin(`DPS${'0'.repeat(42)}`);

    expect(result.governmentError).toEqual({
      code: 'E002',
      message: 'Identificador de DPS inválido',
    });
  });

  it('reports empty SEFIN error responses without inventing details', async () => {
    const { service } = createService(400);

    const result = await service.probeSefin(`DPS${'0'.repeat(42)}`);

    expect(result.governmentError).toBeUndefined();
    expect(result.governmentResponse).toEqual({ format: 'empty', bytes: 0 });
  });

  it('uses the current parametrizacao convenio route', async () => {
    const { service, client } = createService(200);

    await service.probeMunicipality('4202305');

    expect(client.requests).toEqual([
      {
        environment: config.nfse.environment,
        credential: CREDENTIAL,
        service: 'parameters',
        method: 'GET',
        path: '4202305/convenio',
      },
    ]);
  });

  it.each([400, 403, 429, 500])(
    'does not report certificate acceptance on HTTP %i',
    async (status) => {
      const { service } = createService(status);

      const result = await service.probeSefin(`DPS${'0'.repeat(42)}`);

      expect(result.certificateAccepted).toBe(false);
      expect(result.issuanceAuthorized).toBe(false);
    },
  );

  it('reports access denial without claiming issuance permission', async () => {
    const { service } = createService(403);

    const result = await service.probeMunicipality('4205407');

    expect(result.diagnostic).toBe('access_denied');
    expect(result.issuanceAuthorized).toBe(false);
  });

  it('validates municipality codes locally', async () => {
    const { service } = createService(200);

    expect((await service.probeMunicipality('0')).diagnostic).toBe(
      'configuration_error',
    );
  });

  it('reports certificate problems', async () => {
    const { service } = createService(
      new CertificateError('certificate_expired'),
    );

    expect((await service.probeMunicipality('4205407')).diagnostic).toBe(
      'certificate_expired',
    );
  });

  it('reports transport failures', async () => {
    const { service } = createService(new TransportError('timeout'));

    expect((await service.probeMunicipality('4205407')).diagnostic).toBe(
      'timeout',
    );
  });

  it('rethrows unexpected errors', async () => {
    const { service } = createService(new RangeError('bug'));

    await expect(service.probeMunicipality('4205407')).rejects.toThrow(
      RangeError,
    );
  });
});
