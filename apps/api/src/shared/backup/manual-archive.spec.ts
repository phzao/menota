import {
  ARCHIVE_ERROR,
  openArchive,
  packArchive,
  sealArchive,
  unpackArchive,
} from './manual-archive';

const PASSWORD = 'correct horse battery';
const META = {
  formatVersion: 1,
  createdAt: '2026-12-25T13:00:00.000Z',
  appliedMigrations: 8,
};
const FILES = [
  { name: 'database.dump', data: Buffer.from('PGDMP synthetic') },
  { name: 'secrets.json', data: Buffer.from('{"synthetic":true}') },
];

describe('manual backup archive', () => {
  it('round-trips files and metadata with the password', async () => {
    const sealed = await sealArchive(packArchive(META, FILES), PASSWORD);

    const opened = unpackArchive(await openArchive(sealed, PASSWORD));

    expect(opened.meta).toEqual(META);
    expect(opened.files.get('secrets.json')?.toString()).toBe(
      '{"synthetic":true}',
    );
    expect(sealed.includes(Buffer.from('synthetic'))).toBe(false);
  });

  it('refuses a short password', async () => {
    await expect(
      sealArchive(packArchive(META, FILES), 'short'),
    ).rejects.toMatchObject({
      code: ARCHIVE_ERROR.WEAK_PASSWORD,
    });
  });

  it('does not open with another password or after tampering', async () => {
    const sealed = await sealArchive(packArchive(META, FILES), PASSWORD);
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 20] ^= 1;

    await expect(
      openArchive(sealed, 'another password!'),
    ).rejects.toMatchObject({
      code: ARCHIVE_ERROR.CANNOT_OPEN,
    });
    await expect(openArchive(tampered, PASSWORD)).rejects.toMatchObject({
      code: ARCHIVE_ERROR.CANNOT_OPEN,
    });
    await expect(
      openArchive(Buffer.from('not a backup'), PASSWORD),
    ).rejects.toMatchObject({
      code: ARCHIVE_ERROR.UNSUPPORTED,
    });
  });

  it('checks every file against the manifest', () => {
    const plain = packArchive(META, FILES);
    const damaged = Buffer.from(plain);
    damaged[damaged.length - 1] ^= 1;

    expect(() => unpackArchive(damaged)).toThrow(
      expect.objectContaining({ code: ARCHIVE_ERROR.CORRUPTED }),
    );
    expect(() => unpackArchive(plain.subarray(0, plain.length - 1))).toThrow(
      expect.objectContaining({ code: ARCHIVE_ERROR.CORRUPTED }),
    );
  });
});
