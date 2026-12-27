import { parseDanfseXml } from './danfse-xml';

const accessKey = '12345678901234567890123456789012345678901234567890';
const document = `<?xml version="1.0" encoding="UTF-8"?><NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${accessKey}"><nNFSe>123</nNFSe><dhProc>2026-12-07T09:00:00-03:00</dhProc><DPS><infDPS><tpAmb>2</tpAmb><nDPS>7</nDPS><serie>1</serie><dCompet>2026-12-07</dCompet><dhEmi>2026-12-07T08:00:00-03:00</dhEmi><prest><CNPJ>12345678000199</CNPJ><xNome>Prestador</xNome></prest><serv><cServ><cTribNac>010101</cTribNac><xDescServ>Serviço prestado</xDescServ></cServ></serv><valores><vServPrest><vServ>100.00</vServ></vServPrest></valores></infDPS></DPS></infNFSe></NFSe>`;

describe('authorized DANFSe XML', () => {
  it('reads the authorized NFS-e and its embedded DPS', () => {
    const parsed = parseDanfseXml(document, accessKey);
    expect(parsed.number).toBe('123');
    expect(parsed.dpsNumber).toBe('7');
    expect(parsed.environment).toBe('homologation');
    expect(parsed.serviceDescription).toBe('Serviço prestado');
  });

  it('rejects mismatched access keys', () => {
    expect(() => parseDanfseXml(document, '9'.repeat(50))).toThrow(
      'document_key_mismatch',
    );
  });

  it('rejects external entity definitions', () => {
    expect(() =>
      parseDanfseXml(
        `<!DOCTYPE nfse SYSTEM "file:///etc/passwd">${document}`,
        accessKey,
      ),
    ).toThrow('invalid_authorized_xml');
  });

  it('rejects invalid environment', () => {
    expect(() =>
      parseDanfseXml(
        document.replace('<tpAmb>2</tpAmb>', '<tpAmb>3</tpAmb>'),
        accessKey,
      ),
    ).toThrow('invalid_authorized_xml');
  });
});
