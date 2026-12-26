import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  certificateDigest,
  certificateHolderMatches,
} from './certificate-identity';

function certificate(subject: string, san?: string): X509Certificate {
  const directory = mkdtempSync(join(tmpdir(), 'me-nota-cert-test-'));
  try {
    const key = join(directory, 'key.pem');
    const cert = join(directory, 'cert.pem');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        key,
        '-out',
        cert,
        '-days',
        '1',
        '-subj',
        subject,
        ...(san ? ['-addext', `subjectAltName=${san}`] : []),
      ],
      { stdio: 'ignore' },
    );
    return new X509Certificate(readFileSync(cert));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('structured certificate identity', () => {
  it('accepts a matching structured serialNumber', () => {
    const cert = certificate('/CN=Test Issuer/serialNumber=52998224725');
    expect(
      certificateHolderMatches(cert, { type: 'cpf', value: '52998224725' }),
    ).toBe(true);
  });
  it('reads an ICP-Brasil e-CNPJ OCTET STRING otherName', () => {
    const cert = certificate(
      '/CN=Test Issuer',
      'otherName:2.16.76.1.3.3;OCTETSTRING:12345678000195',
    );
    expect(
      certificateHolderMatches(cert, { type: 'cnpj', value: '12345678000195' }),
    ).toBe(true);
  });
  it('ignores the responsible person identity in an e-CNPJ', () => {
    const cert = certificate(
      '/CN=Test Issuer',
      'otherName:2.16.76.1.3.3;OCTETSTRING:12345678000195,otherName:2.16.76.1.3.4;OCTETSTRING:0101199952998224725',
    );
    expect(
      certificateHolderMatches(cert, { type: 'cnpj', value: '12345678000195' }),
    ).toBe(true);
  });
  it('rejects a different CNPJ in an OCTET STRING', () => {
    const cert = certificate(
      '/CN=Test Issuer',
      'otherName:2.16.76.1.3.3;OCTETSTRING:12345678000195',
    );
    expect(
      certificateHolderMatches(cert, { type: 'cnpj', value: '98765432000198' }),
    ).toBe(false);
  });
  it('reads the traditional e-CNPJ otherName', () => {
    const cert = certificate(
      '/CN=Test Issuer',
      'otherName:2.16.76.1.3.3;UTF8:12345678000195',
    );
    expect(
      certificateHolderMatches(cert, { type: 'cnpj', value: '12345678000195' }),
    ).toBe(true);
  });
  it('reads the traditional e-CPF otherName', () => {
    const cert = certificate(
      '/CN=Test Issuer',
      'otherName:2.16.76.1.3.1;UTF8:0101199952998224725',
    );
    expect(
      certificateHolderMatches(cert, { type: 'cpf', value: '52998224725' }),
    ).toBe(true);
  });
  it('rejects a document found only in CN', () => {
    const cert = certificate('/CN=52998224725');
    expect(
      certificateHolderMatches(cert, { type: 'cpf', value: '52998224725' }),
    ).toBe(false);
  });
  it('rejects two structured identities that disagree', () => {
    const cert = certificate(
      '/CN=Test Issuer/serialNumber=52998224725',
      'otherName:2.16.76.1.3.1;UTF8:0101199911144477735',
    );
    expect(
      certificateHolderMatches(cert, { type: 'cpf', value: '52998224725' }),
    ).toBe(false);
  });
  it('rejects a different document', () => {
    const cert = certificate('/CN=Test Issuer/serialNumber=52998224725');
    expect(
      certificateHolderMatches(cert, { type: 'cpf', value: '11144477735' }),
    ).toBe(false);
  });
});

describe('certificateDigest', () => {
  it('is the SHA-256 of the DER certificate in lowercase hex', () => {
    const cert = certificate('/CN=Test Issuer/serialNumber=52998224725');

    expect(certificateDigest(cert)).toBe(
      cert.fingerprint256.replaceAll(':', '').toLowerCase(),
    );
  });
});
