import type { ExecutionContext } from '@nestjs/common';
import { createParamDecorator, UnauthorizedException } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import type { KeyIdentity } from '../domain/access.types';
import { ACCESS_ERROR } from '../domain/access.types';

export const CurrentApiKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): KeyIdentity => {
    const identity = context
      .switchToHttp()
      .getRequest<FastifyRequest>().apiKeyIdentity;

    if (!identity) {
      throw new UnauthorizedException({ error: ACCESS_ERROR.INVALID_API_KEY });
    }

    return identity;
  },
);
