import { X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  ICP_TRUST_DIRECTORY,
  parseTrustManifest,
  TRUST_MANIFEST_FILE,
} from '../shared/certificate/trust-store';

import { failureReason } from './failure-reason';

const EXIT_FAILURE = 1;

async function main(): Promise<void> {
  const manifest = parseTrustManifest(
    await readFile(join(ICP_TRUST_DIRECTORY, TRUST_MANIFEST_FILE), 'utf8'),
  );
  if (manifest.certificates.length === 0) {
    process.stdout.write('No ICP-Brasil certificates are trusted yet.\n');
    process.exitCode = EXIT_FAILURE;
    return;
  }

  for (const entry of manifest.certificates) {
    const certificate = new X509Certificate(
      await readFile(join(ICP_TRUST_DIRECTORY, entry.file)),
    );
    process.stdout.write(
      [
        `${entry.role}: ${entry.subject}`,
        `  valid until: ${certificate.validTo}`,
        `  SHA-256 fingerprint: ${certificate.fingerprint256}`,
        '',
      ].join('\n'),
    );
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `Could not list certificates: ${failureReason(error)}\n`,
  );
  process.exitCode = EXIT_FAILURE;
});
