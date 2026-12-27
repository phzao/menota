import type { FastifyInstance } from 'fastify';

export const BACKUP_CONTENT_TYPE = 'application/octet-stream';
export const MAX_BACKUP_BYTES = 256 * 1024 * 1024;

export function registerBackupUpload(instance: FastifyInstance): void {
  instance.addContentTypeParser(
    BACKUP_CONTENT_TYPE,
    { parseAs: 'buffer', bodyLimit: MAX_BACKUP_BYTES },
    (_request, body, done) => done(null, body),
  );
}
