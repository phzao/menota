import { Inject, Injectable, OnModuleInit } from '@nestjs/common';

import { sha256Hex } from '../crypto/sha256';
import { FederalDocument } from '../fiscal/federal-document';
import {
  CURRENT_ISSUER,
  CurrentIssuer,
} from '../settings/store/current-issuer';
import { StoredSettings } from '../settings/store/settings.repository';

import {
  CERTIFICATE_ERROR,
  CertificateError,
  CertificateMaterial,
  CertificateProvider,
} from './certificate.port';
import { CertificateInspector } from './certificate-inspector';
import { CERTIFICATE_SOURCE, CertificateSource } from './certificate-source';
import { isRevokedAssessment } from './revocation';
import { REVOCATION_MONITOR, RevocationMonitor } from './revocation-monitor';

interface CachedMaterial {
  key: string;
  material: Promise<CertificateMaterial>;
}

function cacheKey(
  pfx: Buffer,
  passphrase: string,
  holder: FederalDocument | null,
): string {
  return sha256Hex(
    Buffer.concat([
      pfx,
      Buffer.from(
        `\n${passphrase}\n${holder?.type ?? ''}:${holder?.value ?? ''}`,
      ),
    ]),
  );
}

@Injectable()
export class PfxCertificateProvider
  implements CertificateProvider, OnModuleInit
{
  private cached: CachedMaterial | null = null;

  constructor(
    @Inject(CERTIFICATE_SOURCE) private readonly source: CertificateSource,
    @Inject(CURRENT_ISSUER) private readonly issuer: CurrentIssuer,
    @Inject(REVOCATION_MONITOR) private readonly revocation: RevocationMonitor,
    private readonly inspector: CertificateInspector,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!(await this.source.isConfigured())) return;
    if (this.source.checkedAtStartup) {
      await this.load();
      return;
    }
    this.load().catch(() => undefined);
  }

  async load(settings?: StoredSettings): Promise<CertificateMaterial> {
    const { pfx, password } = await this.source.load(settings);
    const issuer = settings ? settings.issuer : await this.issuer.current();
    const holder = issuer?.document ?? null;
    const material = await this.materialFor(pfx, password, holder);

    if (material.expiresAt.getTime() <= Date.now()) {
      throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_EXPIRED);
    }
    if (isRevokedAssessment(this.revocation.assessment(material.digest))) {
      throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_REVOKED);
    }

    return material;
  }

  private materialFor(
    pfx: Buffer,
    passphrase: string,
    holder: FederalDocument | null,
  ): Promise<CertificateMaterial> {
    const key = cacheKey(pfx, passphrase, holder);
    if (this.cached?.key === key) return this.cached.material;

    const entry: CachedMaterial = {
      key,
      material: this.inspector
        .inspect(pfx, passphrase, holder)
        .then((inspected) => {
          this.revocation.track({
            digest: inspected.material.digest,
            certificate: inspected.certificate,
            issuer: inspected.issuer,
          });
          return inspected.material;
        }),
    };
    entry.material.catch(() => {
      if (this.cached === entry) this.cached = null;
    });
    this.cached = entry;
    return entry.material;
  }
}
