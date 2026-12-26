export const DANFSE_GENERATOR = 'DANFSE_GENERATOR';

export interface DanfseGenerator {
  generate(authorizedXml: string, accessKey: string): Promise<Buffer>;
}
