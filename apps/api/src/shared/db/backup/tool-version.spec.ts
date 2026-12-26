import { toolMajorVersion } from './tool-version';

describe('toolMajorVersion', () => {
  it.each([
    ['pg_dump (PostgreSQL) 16.10', 16],
    ['pg_restore (PostgreSQL) 17.2 (Debian 17.2-1.pgdg120+1)', 17],
    ['pg_dump (PostgreSQL) 18beta1', 18],
    ['unknown tool 16', null],
    ['', null],
  ])('reads %j', (output, expected) => {
    expect(toolMajorVersion(output)).toBe(expected);
  });
});
