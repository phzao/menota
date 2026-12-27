import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface SyntheticCertificate {
  root: X509Certificate;
  pfxBase64: string;
}

export function syntheticIcpCertificate(
  document: string,
  password: string,
): SyntheticCertificate {
  const directory = mkdtempSync(join(tmpdir(), 'me-nota-synthetic-icp-'));
  const openssl = (args: string[]) =>
    execFileSync('openssl', args, { cwd: directory, stdio: 'ignore' });

  try {
    openssl([
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      'root.key',
      '-out',
      'root.pem',
      '-days',
      '2',
      '-subj',
      '/CN=Synthetic Root',
      '-addext',
      'basicConstraints=critical,CA:TRUE',
      '-addext',
      'keyUsage=critical,keyCertSign,cRLSign',
    ]);
    writeFileSync(
      join(directory, 'leaf.ext'),
      `basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=clientAuth\nsubjectAltName=otherName:2.16.76.1.3.3;OCTETSTRING:${document}\n`,
    );
    openssl([
      'req',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      'leaf.key',
      '-out',
      'leaf.csr',
      '-subj',
      '/CN=Synthetic Issuer',
    ]);
    openssl([
      'x509',
      '-req',
      '-in',
      'leaf.csr',
      '-CA',
      'root.pem',
      '-CAkey',
      'root.key',
      '-set_serial',
      '7',
      '-out',
      'leaf.pem',
      '-days',
      '1',
      '-extfile',
      'leaf.ext',
    ]);
    openssl([
      'pkcs12',
      '-export',
      '-inkey',
      'leaf.key',
      '-in',
      'leaf.pem',
      '-out',
      'leaf.pfx',
      '-passout',
      `pass:${password}`,
    ]);
    return {
      root: new X509Certificate(readFileSync(join(directory, 'root.pem'))),
      pfxBase64: readFileSync(join(directory, 'leaf.pfx')).toString('base64'),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
