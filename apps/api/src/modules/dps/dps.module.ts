import { Module } from '@nestjs/common';

import { DpsService } from './application/dps.service';
import { DPS_PREPARER } from './domain/ports/dps-preparer';
import { DPS_SCHEMA_VALIDATOR } from './domain/ports/dps-schema-validator';
import { DPS_SIGNER } from './domain/ports/dps-signer';
import { XmldsigDpsSigner } from './infra/xmldsig-dps.signer';
import { XmllintSchemaValidator } from './infra/xmllint-schema.validator';

@Module({
  providers: [
    { provide: DPS_PREPARER, useClass: DpsService },
    { provide: DPS_SIGNER, useClass: XmldsigDpsSigner },
    { provide: DPS_SCHEMA_VALIDATOR, useClass: XmllintSchemaValidator },
  ],
  exports: [DPS_PREPARER, DPS_SCHEMA_VALIDATOR],
})
export class DpsModule {}
