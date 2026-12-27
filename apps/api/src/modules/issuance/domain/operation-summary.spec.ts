import { nfseNumberOf, summaryOfDpsXml } from './operation-summary';

const DPS = `<DPS><infDPS Id="DPS1"><dhEmi>2026-12-20T10:00:00-03:00</dhEmi>
<prest><CNPJ>12345678000195</CNPJ></prest>
<toma><CNPJ>11222333000181</CNPJ><xNome>Cliente &amp; Filhos</xNome></toma>
<serv><cServ><xDescServ>${'x'.repeat(250)}</xDescServ></cServ></serv>
<valores><vServPrest><vServ>1500.00</vServ></vServPrest></valores></infDPS></DPS>`;

describe('operation summary', () => {
  it('reads the taker, amount, date and a truncated description from the DPS', () => {
    const summary = summaryOfDpsXml(DPS);

    expect(summary).toMatchObject({
      takerDocument: '11222333000181',
      takerName: 'Cliente & Filhos',
      serviceAmount: '1500.00',
    });
    expect(summary.issuedAt?.toISOString()).toBe('2026-12-20T13:00:00.000Z');
    expect(summary.serviceDescription).toHaveLength(200);
  });

  it('does not take the provider document as the taker', () => {
    expect(
      summaryOfDpsXml(DPS.replace(/<toma>[\s\S]*<\/toma>/, '')).takerDocument,
    ).toBeNull();
  });

  it('reads the NFS-e number from the authorized XML', () => {
    expect(nfseNumberOf('<infNFSe><nNFSe>42</nNFSe></infNFSe>')).toBe('42');
    expect(nfseNumberOf(null)).toBeNull();
  });
});
