import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  allowsSigningAndClientAuth,
  chainReachesRoot,
  expiresWithin,
  pairWithPrivateKey,
} from './certificate-checks';
import {
  parseTrustManifest,
  TRUST_ROLE,
  trustedCertificate,
  trustEntryFor,
  withTrustEntry,
} from './trust-store';

const CA_EXTENSIONS =
  'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n';
const ICP_LEAF_EXTENSIONS =
  'basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,nonRepudiation,keyEncipherment\nextendedKeyUsage=clientAuth,emailProtection\n';

interface Issued {
  certificate: X509Certificate;
  keyPem: string;
  keyPath: string;
  certPath: string;
}

let directory: string;
let counter = 0;

function openssl(args: string[]): void {
  execFileSync('openssl', args, { stdio: 'ignore' });
}

function selfSignedCa(name: string): Issued {
  counter += 1;
  const keyPath = join(directory, `ca-${counter}.key`);
  const certPath = join(directory, `ca-${counter}.pem`);
  openssl([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    keyPath,
    '-out',
    certPath,
    '-days',
    '2',
    '-subj',
    `/CN=${name}`,
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-addext',
    'keyUsage=critical,keyCertSign,cRLSign',
  ]);
  return {
    certificate: new X509Certificate(readFileSync(certPath)),
    keyPem: readFileSync(keyPath, 'utf8'),
    keyPath,
    certPath,
  };
}

function issue(name: string, issuer: Issued, extensions: string): Issued {
  counter += 1;
  const keyPath = join(directory, `cert-${counter}.key`);
  const csrPath = join(directory, `cert-${counter}.csr`);
  const certPath = join(directory, `cert-${counter}.pem`);
  const extPath = join(directory, `cert-${counter}.ext`);
  writeFileSync(extPath, extensions);
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    keyPath,
    '-out',
    csrPath,
    '-subj',
    `/CN=${name}`,
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    csrPath,
    '-CA',
    issuer.certPath,
    '-CAkey',
    issuer.keyPath,
    '-set_serial',
    String(counter),
    '-out',
    certPath,
    '-days',
    '1',
    '-extfile',
    extPath,
  ]);
  return {
    certificate: new X509Certificate(readFileSync(certPath)),
    keyPem: readFileSync(keyPath, 'utf8'),
    keyPath,
    certPath,
  };
}

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'me-nota-trust-test-'));
});

afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('certificate checks', () => {
  it('pairs the private key with its certificate regardless of order', () => {
    const root = selfSignedCa('Root');
    const leaf = issue('Leaf', root, ICP_LEAF_EXTENSIONS);

    const pair = pairWithPrivateKey(leaf.keyPem, [
      root.certificate.toString(),
      leaf.certificate.toString(),
    ]);

    expect(pair?.leaf.fingerprint256).toBe(leaf.certificate.fingerprint256);
    expect(pair?.others).toHaveLength(1);
  });

  it('rejects a key that belongs to no certificate', () => {
    const root = selfSignedCa('Root');
    const other = selfSignedCa('Other');

    expect(
      pairWithPrivateKey(other.keyPem, [root.certificate.toString()]),
    ).toBeNull();
  });

  it('accepts the usage of an ICP-Brasil A1 certificate', () => {
    const root = selfSignedCa('Root');

    expect(
      allowsSigningAndClientAuth(
        issue('Leaf', root, ICP_LEAF_EXTENSIONS).certificate,
      ),
    ).toBe(true);
  });

  it('rejects a certificate without digital signature', () => {
    const root = selfSignedCa('Root');
    const leaf = issue(
      'Encryption only',
      root,
      'keyUsage=critical,keyEncipherment\nextendedKeyUsage=clientAuth\n',
    );

    expect(allowsSigningAndClientAuth(leaf.certificate)).toBe(false);
  });

  it('rejects a certificate restricted to server authentication', () => {
    const root = selfSignedCa('Root');
    const leaf = issue(
      'Server',
      root,
      'keyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n',
    );

    expect(allowsSigningAndClientAuth(leaf.certificate)).toBe(false);
  });

  it('warns when fewer than 30 days remain', () => {
    const root = selfSignedCa('Root');

    expect(expiresWithin(root.certificate, new Date())).toBe(true);
  });

  it('reaches a pinned root through the intermediate in the PFX', () => {
    const root = selfSignedCa('Root');
    const intermediate = issue('Intermediate', root, CA_EXTENSIONS);
    const leaf = issue('Leaf', intermediate, ICP_LEAF_EXTENSIONS);

    expect(
      chainReachesRoot(
        leaf.certificate,
        [intermediate.certificate],
        { roots: [root.certificate], intermediates: [] },
        new Date(),
      ),
    ).toBe(true);
  });

  it('reaches a pinned root through a pinned intermediate', () => {
    const root = selfSignedCa('Root');
    const intermediate = issue('Intermediate', root, CA_EXTENSIONS);
    const leaf = issue('Leaf', intermediate, ICP_LEAF_EXTENSIONS);

    expect(
      chainReachesRoot(
        leaf.certificate,
        [],
        {
          roots: [root.certificate],
          intermediates: [intermediate.certificate],
        },
        new Date(),
      ),
    ).toBe(true);
  });

  it('does not trust a root that only comes inside the PFX', () => {
    const root = selfSignedCa('Root');
    const intermediate = issue('Intermediate', root, CA_EXTENSIONS);
    const leaf = issue('Leaf', intermediate, ICP_LEAF_EXTENSIONS);
    const pinned = selfSignedCa('Pinned');

    expect(
      chainReachesRoot(
        leaf.certificate,
        [intermediate.certificate, root.certificate],
        { roots: [pinned.certificate], intermediates: [] },
        new Date(),
      ),
    ).toBe(false);
  });

  it('does not accept an intermediate that is not a CA', () => {
    const root = selfSignedCa('Root');
    const notCa = issue('Not a CA', root, ICP_LEAF_EXTENSIONS);
    const leaf = issue('Leaf', notCa, ICP_LEAF_EXTENSIONS);

    expect(
      chainReachesRoot(
        leaf.certificate,
        [notCa.certificate],
        { roots: [root.certificate], intermediates: [] },
        new Date(),
      ),
    ).toBe(false);
  });
});

describe('ICP-Brasil trust store', () => {
  it('pins a root by the SHA-256 of its file', () => {
    const root = selfSignedCa('Root');
    const { entry, bytes } = trustEntryFor(root.certificate, TRUST_ROLE.ROOT);

    expect(trustedCertificate(entry, bytes).fingerprint256).toBe(
      root.certificate.fingerprint256,
    );
    expect(() =>
      trustedCertificate(entry, Buffer.concat([bytes, Buffer.from('\n')])),
    ).toThrow(expect.objectContaining({ code: 'trust_store_invalid' }));
  });

  it('refuses a root that is not self-signed', () => {
    const root = selfSignedCa('Root');
    const intermediate = issue('Intermediate', root, CA_EXTENSIONS);

    expect(() =>
      trustEntryFor(intermediate.certificate, TRUST_ROLE.ROOT),
    ).toThrow(expect.objectContaining({ code: 'trust_store_invalid' }));
    expect(
      trustEntryFor(intermediate.certificate, TRUST_ROLE.INTERMEDIATE).entry
        .role,
    ).toBe(TRUST_ROLE.INTERMEDIATE);
  });

  it('adds an entry once and keeps the manifest sorted', () => {
    const first = trustEntryFor(selfSignedCa('A').certificate, TRUST_ROLE.ROOT);
    const second = trustEntryFor(
      selfSignedCa('B').certificate,
      TRUST_ROLE.ROOT,
    );

    const manifest = withTrustEntry(
      withTrustEntry({ certificates: [] }, second.entry),
      first.entry,
    );

    expect(withTrustEntry(manifest, first.entry)).toBe(manifest);
    expect(manifest.certificates.map((item) => item.file)).toEqual(
      [first.entry.file, second.entry.file].sort(),
    );
  });

  it('rejects a malformed manifest', () => {
    expect(() => parseTrustManifest('{')).toThrow(
      expect.objectContaining({ code: 'trust_store_invalid' }),
    );
    expect(() => parseTrustManifest('{"certificates":[{"file":"x"}]}')).toThrow(
      expect.objectContaining({ code: 'trust_store_invalid' }),
    );
  });
});
