import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';

import { hasPermission, Permission } from '@shared/access/permissions';

import { ApiKeyService } from '../application/api-key.service';
import { ACCESS_ERROR, AccessError, KeyIdentity } from '../domain/access.types';

import { REQUIRED_PERMISSION } from './require-permission.decorator';

const BEARER_PREFIX = 'Bearer ';

declare module 'fastify' {
  interface FastifyRequest {
    apiKeyIdentity?: KeyIdentity;
  }
}

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly apiKeys: ApiKeyService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const header = request.headers.authorization;
    const token = header?.startsWith(BEARER_PREFIX)
      ? header.slice(BEARER_PREFIX.length)
      : undefined;

    const identity = await this.authenticate(token);
    const required = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRED_PERMISSION,
      [context.getHandler(), context.getClass()],
    );
    if (required && !hasPermission(identity, required)) {
      throw new ForbiddenException({
        error: ACCESS_ERROR.MISSING_PERMISSION,
        permission: required,
      });
    }

    request.apiKeyIdentity = identity;
    return true;
  }

  private async authenticate(token: string | undefined): Promise<KeyIdentity> {
    try {
      return await this.apiKeys.authenticate(token);
    } catch (error) {
      if (!(error instanceof AccessError)) throw error;

      if (error.code === ACCESS_ERROR.AUTHENTICATION_UNAVAILABLE) {
        throw new ServiceUnavailableException({ error: error.code });
      }

      throw new UnauthorizedException({ error: ACCESS_ERROR.INVALID_API_KEY });
    }
  }
}
