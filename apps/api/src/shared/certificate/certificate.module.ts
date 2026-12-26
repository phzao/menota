import { Module } from '@nestjs/common';

import { providerByMode } from '../runtime/provider-by-mode';
import { SettingsStoreModule } from '../settings/store/settings-store.module';

import { CERTIFICATE_PROVIDER } from './certificate.port';
import { CertificateInspector } from './certificate-inspector';
import {
  CERTIFICATE_SOURCE,
  CertificateSource,
  EnvCertificateSource,
  LocalCertificateSource,
} from './certificate-source';
import { CRL_FETCHER, HttpCrlFetcher } from './crl-fetcher';
import { PfxCertificateProvider } from './pfx-certificate.provider';
import { CrlRevocationMonitor, REVOCATION_MONITOR } from './revocation-monitor';
import {
  DatabaseRevocationStateStore,
  MemoryRevocationStateStore,
  REVOCATION_STATE_STORE,
  RevocationStateStore,
} from './revocation-state.store';
import { StoredCertificateCheck } from './stored-certificate-check';
import { FileTrustStore, ICP_TRUST_STORE } from './trust-store';

@Module({
  imports: [SettingsStoreModule],
  providers: [
    { provide: ICP_TRUST_STORE, useClass: FileTrustStore },
    { provide: CRL_FETCHER, useClass: HttpCrlFetcher },
    ...providerByMode<RevocationStateStore>(
      REVOCATION_STATE_STORE,
      MemoryRevocationStateStore,
      DatabaseRevocationStateStore,
    ),
    ...providerByMode<CertificateSource>(
      CERTIFICATE_SOURCE,
      EnvCertificateSource,
      LocalCertificateSource,
    ),
    { provide: REVOCATION_MONITOR, useClass: CrlRevocationMonitor },
    CertificateInspector,
    StoredCertificateCheck,
    { provide: CERTIFICATE_PROVIDER, useClass: PfxCertificateProvider },
  ],
  exports: [
    CERTIFICATE_PROVIDER,
    ICP_TRUST_STORE,
    REVOCATION_MONITOR,
    CertificateInspector,
    StoredCertificateCheck,
  ],
})
export class CertificateModule {}
