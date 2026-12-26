import { X509Certificate } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

import { CertificateError } from '../shared/certificate/certificate.port';
import type { TrustEntry, TrustRole } from '../shared/certificate/trust-store';
import {
  ICP_TRUST_DIRECTORY,
  isSelfSigned,
  parseTrustManifest,
  TRUST_MANIFEST_FILE,
  TRUST_ROLE,
  trustEntryFor,
  withTrustEntry,
} from '../shared/certificate/trust-store';

import { failureReason } from './failure-reason';

const EXIT_FAILURE = 1;
const INVOCATION_DIRECTORY_VARIABLE = 'INIT_CWD';
const JSON_INDENT = 2;
const CERTIFICATE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.crt',
  '.cer',
  '.pem',
  '.der',
]);
const USAGE =
  'Usage: pnpm --filter @nfse/api certs:add <file-or-folder>... [root|intermediate]\n' +
  'Without a role, self-signed certificates are added as roots and the others as intermediates.';

interface Arguments {
  paths: string[];
  role: TrustRole | null;
}

interface PendingFile {
  entry: TrustEntry;
  bytes: Buffer;
}

function isRole(value: string | undefined): value is TrustRole {
  return Object.values(TRUST_ROLE).some((role) => role === value);
}

function invocationDirectory(): string {
  return process.env[INVOCATION_DIRECTORY_VARIABLE] ?? process.cwd();
}

function parseArguments(argv: readonly string[]): Arguments {
  const last = argv.at(-1);
  const role = isRole(last) ? last : null;
  const paths = (role ? argv.slice(0, -1) : argv).map((path) =>
    resolve(invocationDirectory(), path),
  );
  return { paths, role };
}

async function certificateFiles(path: string): Promise<string[]> {
  if (!(await stat(path)).isDirectory()) return [path];
  const files: string[] = [];
  for (const item of await readdir(path, { withFileTypes: true })) {
    const child = join(path, item.name);
    if (item.isDirectory()) {
      files.push(...(await certificateFiles(child)));
    } else if (CERTIFICATE_EXTENSIONS.has(extname(item.name).toLowerCase())) {
      files.push(child);
    }
  }
  return files.sort();
}

function roleOf(
  certificate: X509Certificate,
  requested: TrustRole | null,
): TrustRole {
  if (requested) return requested;
  return isSelfSigned(certificate) ? TRUST_ROLE.ROOT : TRUST_ROLE.INTERMEDIATE;
}

function skipReason(error: unknown): string {
  return error instanceof CertificateError
    ? `not a valid ICP-Brasil CA certificate for that role (${error.code})`
    : failureReason(error);
}

async function main(): Promise<void> {
  const { paths, role } = parseArguments(process.argv.slice(2));
  if (paths.length === 0) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = EXIT_FAILURE;
    return;
  }

  const manifestPath = join(ICP_TRUST_DIRECTORY, TRUST_MANIFEST_FILE);
  let manifest = parseTrustManifest(await readFile(manifestPath, 'utf8'));
  const pending: PendingFile[] = [];
  let present = 0;
  let skipped = 0;
  const now = new Date();

  for (const file of (await Promise.all(paths.map(certificateFiles))).flat()) {
    try {
      const certificate = new X509Certificate(await readFile(file));
      if (new Date(certificate.validTo) < now) {
        process.stdout.write(
          `Skipped ${file}: expired on ${certificate.validTo}\n`,
        );
        skipped += 1;
        continue;
      }
      const { entry, bytes } = trustEntryFor(
        certificate,
        roleOf(certificate, role),
      );
      const updated = withTrustEntry(manifest, entry);
      if (updated === manifest) {
        present += 1;
        continue;
      }
      manifest = updated;
      pending.push({ entry, bytes });
      process.stdout.write(`Added ${entry.role} ${entry.subject}\n`);
    } catch (error) {
      process.stdout.write(`Skipped ${file}: ${skipReason(error)}\n`);
      skipped += 1;
    }
  }

  for (const { entry, bytes } of pending) {
    await writeFile(join(ICP_TRUST_DIRECTORY, entry.file), bytes);
  }
  if (pending.length > 0) {
    await writeFile(
      manifestPath,
      `${JSON.stringify(manifest, null, JSON_INDENT)}\n`,
    );
  }

  process.stdout.write(
    `${pending.length} added, ${present} already trusted, ${skipped} skipped.\n`,
  );
  if (pending.length === 0 && present === 0) process.exitCode = EXIT_FAILURE;
}

main().catch((error: unknown) => {
  process.stderr.write(`Could not add certificates: ${failureReason(error)}\n`);
  process.exitCode = EXIT_FAILURE;
});
