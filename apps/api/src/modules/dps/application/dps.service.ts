import { Inject, Injectable } from '@nestjs/common';

import { sha256Hex } from '@shared/crypto/sha256';
import { NfseSnapshot } from '@shared/settings/nfse-settings.port';

import {
  DPS_ERROR,
  DpsError,
  dpsInputSchema,
  PreparedDps,
} from '../domain/dps.types';
import { createDpsIdentifier } from '../domain/dps-identifier';
import { buildDpsXml } from '../domain/dps-xml';
import { layoutForSchemaPath } from '../domain/layout';
import { DpsPreparer } from '../domain/ports/dps-preparer';
import {
  DPS_SCHEMA_VALIDATOR,
  DpsSchemaValidator,
} from '../domain/ports/dps-schema-validator';
import { DPS_SIGNER, DpsSigner } from '../domain/ports/dps-signer';

@Injectable()
export class DpsService implements DpsPreparer {
  constructor(
    @Inject(DPS_SCHEMA_VALIDATOR)
    private readonly validator: DpsSchemaValidator,
    @Inject(DPS_SIGNER) private readonly signer: DpsSigner,
  ) {}

  async prepare(source: unknown, snapshot: NfseSnapshot): Promise<PreparedDps> {
    const parsed = dpsInputSchema.safeParse(source);
    if (!parsed.success) throw new DpsError(DPS_ERROR.INVALID_DPS);

    const input = parsed.data;
    if (input.environment !== snapshot.environment) {
      throw new DpsError(DPS_ERROR.INVALID_DPS);
    }

    const schemaPath = snapshot.dpsSchemaPath;
    const layout = layoutForSchemaPath(schemaPath);
    if (!layout) throw new DpsError(DPS_ERROR.SCHEMA_UNAVAILABLE);

    const xml = buildDpsXml(input, layout);
    await this.validator.validate(xml, schemaPath);

    const signed = this.signer.sign(xml, snapshot.certificate);
    await this.validator.validate(signed, schemaPath);

    const bytes = Buffer.from(signed, 'utf8');

    return {
      id: createDpsIdentifier(input),
      layout,
      signedXml: bytes,
      sha256: sha256Hex(bytes),
    };
  }
}
