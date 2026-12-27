import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';

import { GlobalExceptionFilter } from './global-exception.filter';

function capture(exception: unknown): { status: number; body: unknown } {
  const result: { status: number; body: unknown } = {
    status: 0,
    body: undefined,
  };
  const reply = {
    status(code: number) {
      result.status = code;
      return reply;
    },
    send(body: unknown) {
      result.body = body;
      return reply;
    },
  };
  const host = new ExecutionContextHost([{}, reply]);

  new GlobalExceptionFilter().catch(exception, host);
  return result;
}

describe('GlobalExceptionFilter', () => {
  it('returns application error codes and details', () => {
    const result = capture(
      new BadRequestException({ error: 'invalid_input', details: ['x'] }),
    );

    expect(result).toEqual({
      status: 400,
      body: { error: 'invalid_input', details: ['x'] },
    });
  });

  it('returns the operation of an idempotency conflict', () => {
    const body = { error: 'idempotency_conflict', operationId: 'operation' };

    expect(capture(new ConflictException(body))).toEqual({ status: 409, body });
  });

  it('drops fields that are not part of the contract', () => {
    expect(
      capture(new ConflictException({ error: 'conflict', internal: 'value' }))
        .body,
    ).toEqual({ error: 'conflict' });
  });

  it('normalizes framework errors to a code', () => {
    expect(capture(new NotFoundException()).body).toEqual({
      error: 'not_found',
    });
  });

  it('hides unexpected errors', () => {
    expect(capture(new Error('database password leaked'))).toEqual({
      status: 500,
      body: { error: 'internal_error' },
    });
  });
});
