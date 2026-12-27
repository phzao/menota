import { parseRestoreMarker, serializeRestoreMarker } from './restore-marker';

describe('restore marker', () => {
  const marker = {
    startedAt: '2026-12-25T19:00:00.000Z',
    safetyDump: 'pre-restore-2026-12-25T19-00-00-000Z.dump.enc',
    safetySecrets: 'pre-restore-2026-12-25T19-00-00-000Z.secrets.json',
  };

  it('round-trips', () => {
    expect(
      parseRestoreMarker(serializeRestoreMarker(marker).toString('utf8')),
    ).toEqual(marker);
  });

  it('treats unreadable content as an unknown marker', () => {
    expect(parseRestoreMarker('{')).toBeNull();
    expect(parseRestoreMarker('{"startedAt":"x"}')).toBeNull();
  });
});
