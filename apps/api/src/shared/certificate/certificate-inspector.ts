import { spawn } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { createSecureContext } from 'node:tls';

import { Inject, Injectable } from '@nestjs/common';

import { isNativeError } from '../errors/native-error';
import { FederalDocument } from '../fiscal/federal-document';
import {
  childProcessEnvironment,
  isMissingExecutable,
} from '../tools/system-tool';

import {
  CERTIFICATE_ERROR,
  CertificateError,
  CertificateMaterial,
} from './certificate.port';
import {
  allowsSigningAndClientAuth,
  CertificatePair,
  chainToRoot,
  isValidAt,
  pairWithPrivateKey,
} from './certificate-checks';
import {
  certificateDigest,
  certificateHolderMatches,
  extractPemBlocks,
} from './certificate-identity';
import { ICP_TRUST_STORE, TrustStore } from './trust-store';

const MAX_OPENSSL_OUTPUT_BYTES = 1048576;
const PASSWORD_VARIABLE = 'NFSE_PFX_LOCAL_PASSWORD';

export interface InspectedCertificate {
  material: CertificateMaterial;
  certificate: X509Certificate;
  issuer: X509Certificate;
}

@Injectable()
export class CertificateInspector {
  constructor(@Inject(ICP_TRUST_STORE) private readonly trust: TrustStore) {}

  async inspect(
    pfx: Buffer,
    passphrase: string,
    holder: FederalDocument | null,
  ): Promise<InspectedCertificate> {
    const { privateKeyPem, pair } = await this.open(pfx, passphrase);
    const certificate = pair.leaf;
    const now = new Date();
    if (!isValidAt(certificate, now)) {
      throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_EXPIRED);
    }
    if (!holder || !certificateHolderMatches(certificate, holder)) {
      throw new CertificateError(
        CERTIFICATE_ERROR.CERTIFICATE_HOLDER_UNVERIFIED,
      );
    }
    if (!allowsSigningAndClientAuth(certificate)) {
      throw new CertificateError(
        CERTIFICATE_ERROR.CERTIFICATE_USAGE_NOT_ALLOWED,
      );
    }

    const chain = chainToRoot(
      certificate,
      pair.others,
      await this.trust.anchors(),
      now,
    );
    const issuer = chain?.[1];
    if (!issuer) {
      throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_CHAIN_UNTRUSTED);
    }

    return {
      certificate,
      issuer,
      material: {
        pfx,
        passphrase,
        privateKeyPem,
        certificatePem: certificate.toString(),
        expiresAt: new Date(certificate.validTo),
        digest: certificateDigest(certificate),
      },
    };
  }

  // Neither expiry nor revocation matters to identify a stored certificate.
  async digest(pfx: Buffer, passphrase: string): Promise<string> {
    const { pair } = await this.open(pfx, passphrase);
    return certificateDigest(pair.leaf);
  }

  private async open(
    pfx: Buffer,
    passphrase: string,
  ): Promise<{ privateKeyPem: string; pair: CertificatePair }> {
    this.assertUsableForTls(pfx, passphrase);

    const blocks = extractPemBlocks(await this.exportPem(pfx, passphrase));
    if (!blocks) {
      throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_INVALID);
    }

    const pair = this.pairWithKey(blocks.privateKeyPem, blocks.certificatePems);
    if (!pair) {
      throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_KEY_MISMATCH);
    }
    return { privateKeyPem: blocks.privateKeyPem, pair };
  }

  private pairWithKey(
    privateKeyPem: string,
    certificatePems: readonly string[],
  ): CertificatePair | null {
    try {
      return pairWithPrivateKey(privateKeyPem, certificatePems);
    } catch (error) {
      if (isNativeError(error)) {
        throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_INVALID);
      }
      throw error;
    }
  }

  private assertUsableForTls(pfx: Buffer, passphrase: string): void {
    try {
      createSecureContext({ pfx, passphrase });
    } catch (error) {
      if (isNativeError(error)) {
        throw new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_INVALID);
      }
      throw error;
    }
  }

  private exportPem(pfx: Buffer, passphrase: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const child = spawn(
        'openssl',
        ['pkcs12', '-nodes', '-in', '-', '-passin', `env:${PASSWORD_VARIABLE}`],
        {
          stdio: ['pipe', 'pipe', 'ignore'],
          env: childProcessEnvironment({ [PASSWORD_VARIABLE]: passphrase }),
        },
      );

      const chunks: Buffer[] = [];
      let length = 0;

      child.stdout.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > MAX_OPENSSL_OUTPUT_BYTES) {
          child.kill();
          return;
        }
        chunks.push(chunk);
      });

      child.on('error', (error) => {
        reject(
          isMissingExecutable(error)
            ? new CertificateError(CERTIFICATE_ERROR.CONFIGURATION_ERROR)
            : error,
        );
      });
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new CertificateError(CERTIFICATE_ERROR.CERTIFICATE_INVALID));
          return;
        }
        resolve(Buffer.concat(chunks).toString('utf8'));
      });

      child.stdin.on('error', reject);
      child.stdin.end(pfx);
    });
  }
}
