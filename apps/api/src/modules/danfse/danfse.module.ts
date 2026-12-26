import { Module } from '@nestjs/common';

import { DanfseService } from './application/danfse.service';
import { DANFSE_GENERATOR } from './domain/ports/danfse-generator';
import { DANFSE_RENDERER } from './domain/ports/danfse-renderer';
import { PdfkitDanfseRenderer } from './infra/danfse-pdf.renderer';

@Module({
  providers: [
    { provide: DANFSE_GENERATOR, useClass: DanfseService },
    { provide: DANFSE_RENDERER, useClass: PdfkitDanfseRenderer },
  ],
  exports: [DANFSE_GENERATOR],
})
export class DanfseModule {}
