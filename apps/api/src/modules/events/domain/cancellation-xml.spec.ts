import { LAYOUT_VERSION } from '@modules/dps/domain/layout';

import { buildCancellationRequestXml } from './cancellation-xml';

const ALPHANUMERIC_KEY =
  '420540722' + '12ABC34501DE35' + '0000000000000012612000' + '0ABC' + '7';

const request = {
  accessKey: ALPHANUMERIC_KEY,
  author: { type: 'cnpj' as const, value: '12345678000195' },
  environment: 'production' as const,
  layoutVersion: LAYOUT_VERSION.V1_02,
  reason: { reasonCode: '2' as const, reason: 'The service was not provided' },
  eventTime: '2026-12-24T12:00:00-03:00',
};

describe('buildCancellationRequestXml', () => {
  it('uses the active layout version', () => {
    expect(buildCancellationRequestXml(request)).toContain('versao="1.02"');
    expect(
      buildCancellationRequestXml({
        ...request,
        layoutVersion: LAYOUT_VERSION.V1_01,
      }),
    ).toContain('versao="1.01"');
  });

  it('writes the author element for CNPJ and CPF issuers', () => {
    expect(buildCancellationRequestXml(request)).toContain(
      '<CNPJAutor>12345678000195</CNPJAutor>',
    );
    expect(
      buildCancellationRequestXml({
        ...request,
        author: { type: 'cpf', value: '52998224725' },
      }),
    ).toContain('<CPFAutor>52998224725</CPFAutor>');
  });

  it('keeps the alphanumeric access key in the request id and chNFSe', () => {
    const xml = buildCancellationRequestXml(request);
    expect(xml).toContain(`Id="PRE${ALPHANUMERIC_KEY}101101"`);
    expect(xml).toContain(`<chNFSe>${ALPHANUMERIC_KEY}</chNFSe>`);
  });
});
