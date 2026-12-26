import { gzipSync } from 'node:zlib';

import {
  cancellationFromLookup,
  confirmedCancellation,
  confirmedCancellationLookup,
} from './event-xml';

const key = '1'.repeat(50);
const acceptedXml = `<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infEvento Id="EVT${key}101101001"><pedRegEvento><infPedReg><chNFSe>${key}</chNFSe><e101101><xDesc>Cancelamento de NFS-e</xDesc></e101101></infPedReg></pedRegEvento></infEvento></evento>`;
const encoded = gzipSync(Buffer.from(acceptedXml)).toString('base64');

describe('cancellation event confirmation', () => {
  it('accepts an event containing the matching invoice key, type and identifier', () => {
    expect(confirmedCancellation({ eventoXmlGZipB64: encoded }, key)).toBe(
      acceptedXml,
    );
  });

  it('rejects an event for a different invoice', () => {
    expect(
      confirmedCancellation({ eventoXmlGZipB64: encoded }, '2'.repeat(50)),
    ).toBeNull();
  });

  it('does not treat a successful HTTP response without official event XML as acceptance', () => {
    expect(confirmedCancellation({ ok: true }, key)).toBeNull();
  });

  it('recognizes a matching event in a collection', () => {
    expect(
      confirmedCancellationLookup(
        { eventos: [{ eventoXmlGZipB64: encoded }] },
        key,
      ),
    ).toBe(acceptedXml);
  });

  it('fails closed for invalid compressed payloads', () => {
    expect(confirmedCancellation({ eventoXmlGZipB64: 'abcd' }, key)).toBeNull();
  });
});

describe('cancellation proof in a lookup response', () => {
  const body = { eventoXmlGZipB64: encoded };

  it('accepts a direct event and a list', () => {
    for (const answer of [body, { eventos: [body] }]) {
      expect(
        cancellationFromLookup(
          { status: 200, body: answer, malformed: false },
          key,
        ),
      ).toBe(acceptedXml);
    }
  });

  it.each([
    ['an HTTP failure', { status: 500, body, malformed: false }],
    ['an unreadable body', { status: 200, body, malformed: true }],
    ['a missing XML', { status: 200, body: {}, malformed: false }],
    ['an empty body', { status: 200, body: null, malformed: false }],
  ])('finds no proof in %s', (_label, response) => {
    expect(cancellationFromLookup(response, key)).toBeNull();
  });

  it('finds no proof for another invoice', () => {
    expect(
      cancellationFromLookup(
        { status: 200, body, malformed: false },
        '2'.repeat(50),
      ),
    ).toBeNull();
  });
});

describe('SEFIN arquivoXml lookup', () => {
  const accessKey = '1'.repeat(45) + 'ABCD3';
  const xml = acceptedXml.replaceAll(key, accessKey).replace('1.01', '1.02');
  const event = {
    chaveAcesso: accessKey,
    tipoEvento: 101101,
    numeroPedidoRegistroEvento: 1,
  };

  const wrapped = Buffer.from(gzipSync(xml).toString('base64')).toString(
    'base64',
  );

  it.each([
    ['double base64 with gzip', wrapped],
    ['XML', xml],
    ['base64', Buffer.from(xml).toString('base64')],
    ['gzip', gzipSync(xml).toString('base64')],
  ])('reads %s from a matching event', (_, arquivoXml) => {
    const body = { eventos: [{ ...event, arquivoXml }] };
    expect(confirmedCancellationLookup(body, accessKey)).toBe(xml);
  });

  it('checks the key after decoding both layers', () => {
    const body = { eventos: [{ ...event, arquivoXml: wrapped }] };
    expect(confirmedCancellationLookup(body, key)).toBeNull();
  });

  it('requires matching XML even when the metadata matches', () => {
    const body = { eventos: [event, { ...event, arquivoXml: acceptedXml }] };
    expect(confirmedCancellationLookup(body, accessKey)).toBeNull();
  });

  it('rejects a different event type and invalid data', () => {
    const eventos = [
      { arquivoXml: xml.replaceAll('e101101', 'e999999') },
      { arquivoXml: 'H4sIxxxx' },
      { arquivoXml: xml.replace('101101001"', '101101002"') },
    ];
    expect(confirmedCancellationLookup({ eventos }, accessKey)).toBeNull();
  });
});
