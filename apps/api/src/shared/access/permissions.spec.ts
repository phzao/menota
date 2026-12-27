import {
  ALL_PERMISSIONS,
  effectivePermissions,
  hasPermission,
  PERMISSION,
} from './permissions';

describe('effectivePermissions', () => {
  it('keeps the stored permissions in a stable order', () => {
    expect(effectivePermissions(['cancel', 'issue'], false)).toEqual([
      PERMISSION.ISSUE,
      PERMISSION.CANCEL,
    ]);
  });

  it('grants manual resolution to keys created as operators', () => {
    const permissions = effectivePermissions(['issue', 'cancel'], true);

    expect(hasPermission({ permissions }, PERMISSION.RESOLVE_OPERATIONS)).toBe(
      true,
    );
    expect(hasPermission({ permissions }, PERMISSION.MANAGE_CERTIFICATE)).toBe(
      false,
    );
  });

  it('refuses an unknown stored permission', () => {
    expect(() => effectivePermissions(['issue', 'root'], false)).toThrow(
      expect.objectContaining({ code: 'unknown_persisted_permission' }),
    );
  });

  it('lists every permission of the panel', () => {
    expect(effectivePermissions([...ALL_PERMISSIONS], false)).toEqual(
      ALL_PERMISSIONS,
    );
  });
});
