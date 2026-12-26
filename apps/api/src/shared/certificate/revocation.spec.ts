import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  crlDistributionUrls,
  isCurrent,
  isRevoked,
  isSignedBy,
  parseCrl,
} from './crl';
import type { CrlFetcher } from './crl-fetcher';
import { CrlFetchError } from './crl-fetcher';
import type { RevocationRecord, RevocationTarget } from './revocation';
import {
  assessRevocation,
  deserializeRevocationState,
  EMPTY_REVOCATION_STATE,
  nextRefreshDelay,
  REVOCATION_FAILURE,
  REVOCATION_POLICY,
  REVOCATION_STATUS,
  serializeRevocationState,
} from './revocation';
import { CrlRevocationMonitor } from './revocation-monitor';
import { MemoryRevocationStateStore } from './revocation-state.store';

const CRL_URL = 'http://lcr.example.test/ac.crl';
const LEAF_EXTENSIONS = `basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature\ncrlDistributionPoints=URI:${CRL_URL},URI:ldap://directory.example.test/ac\n`;
const HOUR_MS = 3_600_000;

let directory: string;
let ca: X509Certificate;
let revokedLeaf: X509Certificate;
let goodLeaf: X509Certificate;
let crlPem: Buffer;
let crlDer: Buffer;

function openssl(args: string[]): void {
  execFileSync('openssl', args, { cwd: directory, stdio: 'ignore' });
}

function issueLeaf(name: string, serial: number): X509Certificate {
  openssl([
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    `${name}.key`,
    '-out',
    `${name}.csr`,
    '-subj',
    `/CN=${name}`,
  ]);
  openssl([
    'x509',
    '-req',
    '-in',
    `${name}.csr`,
    '-CA',
    'ca.pem',
    '-CAkey',
    'ca.key',
    '-set_serial',
    String(serial),
    '-out',
    `${name}.pem`,
    '-days',
    '1',
    '-extfile',
    'leaf.ext',
  ]);
  return new X509Certificate(readFileSync(join(directory, `${name}.pem`)));
}

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'me-nota-crl-test-'));
  openssl([
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'ca.key',
    '-out',
    'ca.pem',
    '-days',
    '2',
    '-subj',
    '/CN=Test CA',
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-addext',
    'keyUsage=critical,keyCertSign,cRLSign',
  ]);
  writeFileSync(join(directory, 'leaf.ext'), LEAF_EXTENSIONS);
  writeFileSync(join(directory, 'index.txt'), '');
  writeFileSync(join(directory, 'crlnumber'), '01\n');
  writeFileSync(
    join(directory, 'ca.cnf'),
    '[ ca ]\ndefault_ca = test\n[ test ]\ndatabase = index.txt\ncrlnumber = crlnumber\ndefault_md = sha512\ndefault_crl_days = 1\ncertificate = ca.pem\nprivate_key = ca.key\n',
  );

  ca = new X509Certificate(readFileSync(join(directory, 'ca.pem')));
  revokedLeaf = issueLeaf('revoked', 300);
  goodLeaf = issueLeaf('good', 301);
  openssl(['ca', '-config', 'ca.cnf', '-revoke', 'revoked.pem', '-batch']);
  openssl(['ca', '-config', 'ca.cnf', '-gencrl', '-out', 'crl.pem', '-batch']);
  openssl(['crl', '-in', 'crl.pem', '-outform', 'DER', '-out', 'crl.der']);
  crlPem = readFileSync(join(directory, 'crl.pem'));
  crlDer = readFileSync(join(directory, 'crl.der'));
});

afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

function target(certificate: X509Certificate): RevocationTarget {
  return { digest: certificate.fingerprint256, certificate, issuer: ca };
}

class FakeFetcher implements CrlFetcher {
  replies: (Buffer | Error)[] = [];
  urls: string[] = [];

  async fetch(url: string): Promise<Buffer> {
    this.urls.push(url);
    const reply = this.replies.shift() ?? new CrlFetchError();
    if (reply instanceof Error) throw reply;
    return reply;
  }
}

describe('CRL', () => {
  it.each([
    ['PEM', () => crlPem],
    ['DER', () => crlDer],
  ])('reads a %s list signed by the issuer', (_format, bytes) => {
    const crl = parseCrl(bytes());

    expect(isSignedBy(crl, ca)).toBe(true);
    expect(isCurrent(crl, new Date())).toBe(true);
    expect(isRevoked(crl, revokedLeaf)).toBe(true);
    expect(isRevoked(crl, goodLeaf)).toBe(false);
  });

  it('rejects a list whose content was changed', () => {
    const tampered = Buffer.from(crlDer);
    tampered[tampered.length - 1] ^= 0xff;

    expect(isSignedBy(parseCrl(tampered), ca)).toBe(false);
  });

  it('rejects a list signed by another key', () => {
    expect(isSignedBy(parseCrl(crlDer), goodLeaf)).toBe(false);
  });

  it('is not current after nextUpdate', () => {
    const crl = parseCrl(crlDer);
    const later = new Date((crl.nextUpdate?.getTime() ?? 0) + HOUR_MS);

    expect(isCurrent(crl, later)).toBe(false);
  });

  it('reads only HTTP distribution points', () => {
    expect(crlDistributionUrls(goodLeaf)).toEqual([CRL_URL]);
    expect(crlDistributionUrls(ca)).toEqual([]);
  });
});

describe('revocation assessment', () => {
  const at = new Date('2026-12-25T12:00:00Z');
  const record: RevocationRecord = {
    digest: 'digest',
    revoked: false,
    thisUpdate: new Date('2026-12-25T00:00:00Z'),
    nextUpdate: new Date('2026-12-26T00:00:00Z'),
    checkedAt: at,
  };

  it('is unchecked until a list was verified for this certificate', () => {
    expect(assessRevocation(EMPTY_REVOCATION_STATE, 'digest', at).status).toBe(
      REVOCATION_STATUS.UNCHECKED,
    );
    expect(
      assessRevocation(
        { ...EMPTY_REVOCATION_STATE, record },
        'other-digest',
        at,
      ).status,
    ).toBe(REVOCATION_STATUS.UNCHECKED);
  });

  it('keeps a current list while the lookup is failing', () => {
    const assessment = assessRevocation(
      {
        record,
        lastAttemptAt: at,
        lastFailure: REVOCATION_FAILURE.UNAVAILABLE,
      },
      'digest',
      at,
    );

    expect(assessment).toMatchObject({
      status: REVOCATION_STATUS.GOOD,
      lastFailure: REVOCATION_FAILURE.UNAVAILABLE,
    });
  });

  it('becomes stale after nextUpdate', () => {
    const later = new Date('2026-12-26T00:00:01Z');

    expect(
      assessRevocation({ ...EMPTY_REVOCATION_STATE, record }, 'digest', later)
        .status,
    ).toBe(REVOCATION_STATUS.STALE);
  });

  it('refreshes daily or at nextUpdate, whichever comes first', () => {
    const state = { record, lastAttemptAt: at, lastFailure: null };

    expect(nextRefreshDelay(state, 'digest', at)).toBe(12 * HOUR_MS);
  });

  it('retries a failed lookup sooner', () => {
    const state = {
      ...EMPTY_REVOCATION_STATE,
      lastAttemptAt: at,
      lastFailure: REVOCATION_FAILURE.UNAVAILABLE,
    };

    expect(nextRefreshDelay(state, 'digest', at)).toBe(
      REVOCATION_POLICY.RETRY_INTERVAL_MS,
    );
  });
});

describe('CrlRevocationMonitor', () => {
  let fetcher: FakeFetcher;
  let monitor: CrlRevocationMonitor;

  beforeEach(() => {
    fetcher = new FakeFetcher();
    monitor = new CrlRevocationMonitor(
      fetcher,
      new MemoryRevocationStateStore(),
    );
  });

  afterEach(() => {
    monitor.onModuleDestroy();
  });

  it('marks a certificate that is not on the list as good', async () => {
    fetcher.replies = [crlDer];
    monitor.track(target(goodLeaf));

    const assessment = await monitor.refreshNow();

    expect(assessment?.status).toBe(REVOCATION_STATUS.GOOD);
    expect(fetcher.urls[0]).toBe(CRL_URL);
  });

  it('marks a revoked certificate', async () => {
    fetcher.replies = [crlPem];
    monitor.track(target(revokedLeaf));
    await monitor.refreshNow();

    expect(monitor.assessment(revokedLeaf.fingerprint256).status).toBe(
      REVOCATION_STATUS.REVOKED,
    );
  });

  it('keeps the last valid list when the lookup fails', async () => {
    fetcher.replies = [crlDer];
    monitor.track(target(goodLeaf));
    await monitor.refreshNow();

    fetcher.replies = [new CrlFetchError()];
    const assessment = await monitor.refreshNow();

    expect(assessment).toMatchObject({
      status: REVOCATION_STATUS.GOOD,
      lastFailure: REVOCATION_FAILURE.UNAVAILABLE,
    });
  });

  it('does not accept a list signed by someone else', async () => {
    fetcher.replies = [crlDer, crlDer];
    monitor.track({ ...target(goodLeaf), issuer: revokedLeaf });

    const assessment = await monitor.refreshNow();

    expect(assessment).toMatchObject({
      status: REVOCATION_STATUS.UNCHECKED,
      lastFailure: REVOCATION_FAILURE.INVALID_LIST,
    });
  });
});

describe('stored revocation state', () => {
  it('round-trips through JSON', () => {
    const state = {
      record: {
        digest: 'digest',
        revoked: false,
        thisUpdate: new Date('2026-12-25T00:00:00Z'),
        nextUpdate: new Date('2026-12-26T00:00:00Z'),
        checkedAt: new Date('2026-12-25T01:00:00Z'),
      },
      lastAttemptAt: new Date('2026-12-25T01:00:00Z'),
      lastFailure: REVOCATION_FAILURE.UNAVAILABLE,
    };

    expect(
      deserializeRevocationState(
        JSON.parse(JSON.stringify(serializeRevocationState(state))),
      ),
    ).toEqual(state);
  });

  it('ignores anything that is not a stored state', () => {
    expect(deserializeRevocationState('garbage')).toEqual(
      EMPTY_REVOCATION_STATE,
    );
  });
});
