import { PdfkitDanfseRenderer } from '../infra/danfse-pdf.renderer';

import { DanfseService } from './danfse.service';

const accessKey = '12345678901234567890123456789012345678901234567890';
const xml = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${accessKey}"><nNFSe>10</nNFSe><DPS><infDPS><tpAmb>2</tpAmb><prest><CNPJ>12345678000199</CNPJ></prest></infDPS></DPS></infNFSe></NFSe>`;

describe('DANFSe PDF', () => {
  it('renders an A4 PDF from authorized XML', async () => {
    const service = new DanfseService(new PdfkitDanfseRenderer());
    const result = await service.generate(xml, accessKey);
    expect(result.subarray(0, 5).toString()).toBe('%PDF-');
    expect(result.length).toBeGreaterThan(1000);
  });

  it('refuses a document for another access key', async () => {
    const service = new DanfseService(new PdfkitDanfseRenderer());
    await expect(service.generate(xml, '0'.repeat(50))).rejects.toThrow();
  });
});
