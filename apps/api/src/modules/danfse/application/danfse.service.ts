import { Inject, Injectable } from '@nestjs/common';

import { parseDanfseXml } from '../domain/danfse-xml';
import { DanfseGenerator } from '../domain/ports/danfse-generator';
import {
  DANFSE_RENDERER,
  DanfseRenderer,
} from '../domain/ports/danfse-renderer';

@Injectable()
export class DanfseService implements DanfseGenerator {
  constructor(
    @Inject(DANFSE_RENDERER) private readonly renderer: DanfseRenderer,
  ) {}

  async generate(authorizedXml: string, accessKey: string): Promise<Buffer> {
    const data = parseDanfseXml(authorizedXml, accessKey);

    return this.renderer.render(data);
  }
}
