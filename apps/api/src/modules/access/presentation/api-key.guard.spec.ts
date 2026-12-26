import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PERMISSION, Permission } from '@shared/access/permissions';

import { ApiKeyService } from '../application/api-key.service';
import { ACCESS_ERROR, AccessError, KeyIdentity } from '../domain/access.types';

import { ApiKeyGuard } from './api-key.guard';
import { RequirePermission } from './require-permission.decorator';

@RequirePermission(PERMISSION.ISSUE)
class ProtectedController {
  issue(): void {}

  @RequirePermission(PERMISSION.RESOLVE_OPERATIONS)
  resolve(): void {}
}

const INTEGRATION: KeyIdentity = {
  id: 'key-id',
  contributorIds: ['contributor'],
  permissions: [PERMISSION.ISSUE, PERMISSION.CANCEL],
};

function contextFor(
  handler: keyof ProtectedController,
  authorization?: string,
): { context: ExecutionContext; request: Record<string, unknown> } {
  const request: Record<string, unknown> = {
    headers: authorization ? { authorization } : {},
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ProtectedController.prototype[handler],
    getClass: () => ProtectedController,
  } as unknown as ExecutionContext;
  return { context, request };
}

function guardFor(identity: KeyIdentity | AccessError): ApiKeyGuard {
  const apiKeys = {
    authenticate: async () => {
      if (identity instanceof AccessError) throw identity;
      return identity;
    },
  } as unknown as ApiKeyService;
  return new ApiKeyGuard(apiKeys, new Reflector());
}

describe('ApiKeyGuard permissions', () => {
  it('lets an integration key issue', async () => {
    const { context, request } = contextFor('issue', 'Bearer key');

    await expect(guardFor(INTEGRATION).canActivate(context)).resolves.toBe(
      true,
    );
    expect(request.apiKeyIdentity).toBe(INTEGRATION);
  });

  it('refuses a route that needs a permission the key lacks', async () => {
    const { context, request } = contextFor('resolve', 'Bearer key');

    await expect(
      guardFor(INTEGRATION).canActivate(context),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(request.apiKeyIdentity).toBeUndefined();
  });

  it('lets a key with the method permission through', async () => {
    const operator = {
      ...INTEGRATION,
      permissions: [
        ...INTEGRATION.permissions,
        PERMISSION.RESOLVE_OPERATIONS,
      ] as Permission[],
    };
    const { context } = contextFor('resolve', 'Bearer key');

    await expect(guardFor(operator).canActivate(context)).resolves.toBe(true);
  });

  it('still answers 401 for an invalid key', async () => {
    const { context } = contextFor('issue', 'Bearer wrong');

    await expect(
      guardFor(new AccessError(ACCESS_ERROR.INVALID_API_KEY)).canActivate(
        context,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
