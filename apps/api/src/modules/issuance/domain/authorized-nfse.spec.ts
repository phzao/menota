import { gzipSync } from 'node:zlib';

import { accessKeyFromLookup, authorizationEvidence } from './authorized-nfse';

const accessKey = '1'.repeat(50);

function encode(xml: string): string {
  return gzipSync(Buffer.from(xml, 'utf8')).toString('base64');
}

const dpsId = 'DPS1';

function nfse(infDps: string, id = `NFS${accessKey}`): string {
  return `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="${id}"><DPS>${infDps}</DPS></infNFSe></NFSe>`;
}

function response(body: unknown, status = 200, malformed = false) {
  return { status, body, malformed };
}

const authorizedXml = nfse(`<infDPS Id="${dpsId}"/>`);
const authorizedBody = { nfseXmlGZipB64: encode(authorizedXml) };

describe('authorizationEvidence', () => {
  it('confirms the NFS-e of the requested DPS', () => {
    expect(authorizationEvidence(response(authorizedBody), dpsId)).toEqual({
      authorized: { xml: authorizedXml, accessKey },
      problem: null,
    });
  });

  it.each([0, 302, 400, 404, 500, 503])(
    'ignores a valid NFS-e under HTTP %i',
    (status) => {
      expect(
        authorizationEvidence(response(authorizedBody, status), dpsId),
      ).toEqual({ authorized: null, problem: 'http_failure' });
    },
  );

  it('ignores a malformed response', () => {
    expect(
      authorizationEvidence(response(authorizedBody, 200, true), dpsId),
    ).toEqual({ authorized: null, problem: 'unreadable' });
  });

  it.each([
    null,
    'text',
    [],
    {},
    { nfseXmlGZipB64: 42 },
    { nfseXmlGZipB64: 'not base64!' },
    { nfseXmlGZipB64: Buffer.from('not gzip').toString('base64') },
    { nfseXmlGZipB64: encode('<a><b></a>') },
    { nfseXmlGZipB64: encode('<!DOCTYPE a><a/>') },
    { nfseXmlGZipB64: encode(nfse(`<infDPS Id="${dpsId}"/>`, 'NFS1')) },
  ])('cannot read %j', (body) => {
    expect(authorizationEvidence(response(body), dpsId)).toEqual({
      authorized: null,
      problem: 'unreadable',
    });
  });

  it.each([
    ['another', '<infDPS Id="DPS2"/>'],
    ['no', ''],
    ['an unidentified', '<infDPS/>'],
    ['a repeated', `<infDPS Id="${dpsId}"/><infDPS Id="${dpsId}"/>`],
  ])('rejects an NFS-e with %s DPS', (_label, infDps) => {
    expect(
      authorizationEvidence(
        response({ nfseXmlGZipB64: encode(nfse(infDps)) }),
        dpsId,
      ),
    ).toEqual({ authorized: null, problem: 'dps_mismatch' });
  });
});

describe('accessKeyFromLookup', () => {
  it('reads the access key from a successful lookup', () => {
    expect(
      accessKeyFromLookup({ status: 200, body: { chaveAcesso: accessKey } }),
    ).toBe(accessKey);
  });

  it.each([
    { status: 404, body: { chaveAcesso: accessKey } },
    { status: 200, body: { chaveAcesso: 'short' } },
    { status: 200, body: null },
  ])('returns null for %j', (lookup) => {
    expect(accessKeyFromLookup(lookup)).toBeNull();
  });
});
