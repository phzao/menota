import { randomUUID } from 'node:crypto';

// `certificate.pfx` is the name used before each upload had its own file.
const CERTIFICATE_FILE = /^certificate(?:-[0-9a-f-]{36})?\.pfx$/;

export function newCertificateFile(): string {
  return `certificate-${randomUUID()}.pfx`;
}

export function isCertificateFile(name: string): boolean {
  return CERTIFICATE_FILE.test(name);
}
