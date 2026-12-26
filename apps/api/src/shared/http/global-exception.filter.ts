import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';

import { DomainError } from '../errors/domain-error';

const INTERNAL_ERROR = 'internal_error';

const DEFAULT_CODES: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'invalid_input',
  [HttpStatus.UNAUTHORIZED]: 'unauthorized',
  [HttpStatus.FORBIDDEN]: 'forbidden',
  [HttpStatus.NOT_FOUND]: 'not_found',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'method_not_allowed',
  [HttpStatus.CONFLICT]: 'conflict',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'payload_too_large',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'unsupported_media_type',
  [HttpStatus.TOO_MANY_REQUESTS]: 'too_many_requests',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'service_unavailable',
};

interface ErrorBody {
  error: string;
  details?: unknown;
  operationId?: string;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<FastifyReply>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (!(exception instanceof HttpException)) {
      this.logger.error(this.describe(exception));
    }

    void response.status(status).send(this.body(exception, status));
  }

  private describe(exception: unknown): string {
    if (exception instanceof DomainError) {
      return `${exception.name}: ${exception.code}`;
    }

    return exception instanceof Error ? exception.name : 'UnknownException';
  }

  private body(exception: unknown, status: number): ErrorBody {
    if (!(exception instanceof HttpException)) return { error: INTERNAL_ERROR };

    const payload = exception.getResponse();

    if (this.isApplicationBody(payload)) {
      const { error, details, operationId } = payload;
      return {
        error,
        ...(details === undefined ? {} : { details }),
        ...(typeof operationId === 'string' ? { operationId } : {}),
      };
    }

    return { error: DEFAULT_CODES[status] ?? INTERNAL_ERROR };
  }

  private isApplicationBody(payload: unknown): payload is ErrorBody {
    return (
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string' &&
      !('statusCode' in payload)
    );
  }
}
