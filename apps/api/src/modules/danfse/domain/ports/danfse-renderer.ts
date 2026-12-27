import type { DanfseData } from '../danfse-xml';

export const DANFSE_RENDERER = 'DANFSE_RENDERER';

export interface DanfseRenderer {
  render(data: DanfseData): Promise<Buffer>;
}
