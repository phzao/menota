import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';

import { Injectable } from '@nestjs/common';

import { hasErrorCode } from '@shared/errors/error-code';
import {
  childProcessEnvironment,
  isMissingExecutable,
} from '@shared/tools/system-tool';

import { DPS_ERROR, DpsError } from '../domain/dps.types';
import { DpsSchemaValidator } from '../domain/ports/dps-schema-validator';

const BROKEN_PIPE = 'EPIPE';

@Injectable()
export class XmllintSchemaValidator implements DpsSchemaValidator {
  async validate(xml: string, schemaPath: string): Promise<void> {
    await this.assertSchemaReadable(schemaPath);

    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        'xmllint',
        ['--nonet', '--noout', '--schema', schemaPath, '-'],
        { stdio: ['pipe', 'ignore', 'ignore'], env: childProcessEnvironment() },
      );

      child.on('error', (error) => {
        reject(
          isMissingExecutable(error)
            ? new DpsError(DPS_ERROR.TOOL_UNAVAILABLE)
            : error,
        );
      });
      child.on('close', (code) =>
        code === 0 ? resolve() : reject(new DpsError(DPS_ERROR.SCHEMA_INVALID)),
      );

      child.stdin.on('error', (error) => {
        if (hasErrorCode(error) && error.code === BROKEN_PIPE) return;
        reject(error);
      });
      child.stdin.end(xml);
    });
  }

  private async assertSchemaReadable(schemaPath: string): Promise<void> {
    try {
      await access(schemaPath);
    } catch (error) {
      if (hasErrorCode(error)) throw new DpsError(DPS_ERROR.SCHEMA_UNAVAILABLE);
      throw error;
    }
  }
}
