import { Inject, Injectable } from '@nestjs/common';

import {
  CertificateError,
  CertificateMaterial,
} from '@shared/certificate/certificate.port';
import { RevocationAssessment } from '@shared/certificate/revocation';
import {
  REVOCATION_MONITOR,
  RevocationMonitor,
} from '@shared/certificate/revocation-monitor';
import {
  NFSE_SETTINGS,
  NfseSettingsProvider,
} from '@shared/settings/nfse-settings.port';

import { KeyIdentity } from '@modules/access/domain/access.types';
import {
  CONNECTIVITY_SERVICE,
  ConnectivityProber,
  PROBE_DPS_ID,
} from '@modules/connectivity/domain/connectivity.types';

import {
  CertificateStatusView,
  describeCertificate,
  SefinCheckView,
} from '../domain/certificate-status';
import {
  AUTHORIZED_ISSUANCE_READER,
  AuthorizedIssuanceReader,
} from '../domain/ports/authorized-issuance.reader';

type CertificateLoad =
  | { material: CertificateMaterial; problem: null }
  | { material: null; problem: CertificateError['code'] };

@Injectable()
export class CertificateStatusService {
  constructor(
    @Inject(NFSE_SETTINGS) private readonly settings: NfseSettingsProvider,
    @Inject(CONNECTIVITY_SERVICE)
    private readonly connectivity: ConnectivityProber,
    @Inject(AUTHORIZED_ISSUANCE_READER)
    private readonly issuances: AuthorizedIssuanceReader,
    @Inject(REVOCATION_MONITOR)
    private readonly revocation: RevocationMonitor,
  ) {}

  async status(identity: KeyIdentity): Promise<CertificateStatusView> {
    const { environment } = await this.settings.configuration();
    const [loaded, issuerAuthorized] = await Promise.all([
      this.loadCertificate(),
      this.issuances.hasAuthorizedIssuance(
        environment,
        identity.contributorIds,
      ),
    ]);

    return {
      environment,
      valid: loaded.material !== null,
      problem: loaded.problem,
      certificate: loaded.material
        ? describeCertificate(loaded.material, new Date())
        : null,
      revocation: loaded.material
        ? this.revocation.assessment(loaded.material.digest)
        : null,
      issuerAuthorized,
    };
  }

  async checkSefin(): Promise<SefinCheckView> {
    const result = await this.connectivity.probeSefin(PROBE_DPS_ID);
    return {
      environment: result.environment,
      accepted: result.certificateAccepted,
      diagnostic: result.diagnostic,
    };
  }

  checkRevocation(): Promise<RevocationAssessment | null> {
    return this.revocation.refreshNow();
  }

  private async loadCertificate(): Promise<CertificateLoad> {
    try {
      return { material: await this.settings.credential(), problem: null };
    } catch (error) {
      if (error instanceof CertificateError) {
        return { material: null, problem: error.code };
      }
      throw error;
    }
  }
}
