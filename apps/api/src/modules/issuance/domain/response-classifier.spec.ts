import { gzipSync } from 'node:zlib';

import { governmentCode } from '@shared/sefin/government-response';

import {
  classifyGovernmentResponse,
  classifySubmission,
} from './response-classifier';

describe('government response classification', () => {
  it.each([
    [401, null, 'rejected', 'access', 'reconcile'],
    [403, null, 'rejected', 'access', 'reconcile'],
    [500, null, 'uncertain', 'transport', 'reconcile'],
    [502, { codigo: 'E999' }, 'uncertain', 'transport', 'reconcile'],
    [400, { codigo: 'E999' }, 'uncertain', 'transport', 'reconcile'],
    [
      400,
      { Erros: [{ Codigo: 'E999' }] },
      'uncertain',
      'transport',
      'reconcile',
    ],
    [400, { codigo: 'UNKNOWN' }, 'uncertain', 'unknown', 'reconcile'],
    [400, { erros: [{ Codigo: 'E1235' }] }, 'rejected', 'business', 'none'],
    [400, { erro: { codigo: 'E0008' } }, 'rejected', 'business', 'none'],
    [400, { erro: { codigo: 'E0712' } }, 'rejected', 'business', 'none'],
    [201, null, 'uncertain', 'unknown', 'reconcile'],
  ] as const)(
    'classifies %s %j',
    (status, body, outcome, category, followUp) => {
      const classified = classifyGovernmentResponse(status, body);
      expect(classified).toMatchObject({ outcome, category, followUp });
    },
  );
});

describe('governmentCode', () => {
  it.each([
    [{ codigo: 'E123' }, 'E123'],
    [{ erro: { codigo: 'E1235' } }, 'E1235'],
    [{ erros: [{ codigo: 'E456' }] }, 'E456'],
    [{ Erros: [{ Codigo: 'E789', Descricao: 'x' }] }, 'E789'],
    [{ codigo: 'lowercase' }, null],
    [[{ codigo: 'E1' }], null],
    [null, null],
  ])('reads %j as %s', (body, code) => {
    expect(governmentCode(body)).toBe(code);
  });
});

describe('classifySubmission', () => {
  const accessKey = '2'.repeat(50);
  const dpsId = 'DPS1';
  const xml = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS${accessKey}"><DPS><infDPS Id="${dpsId}"/></DPS></infNFSe></NFSe>`;
  const encoded = gzipSync(Buffer.from(xml)).toString('base64');

  it('treats a decodable 2xx response as authorized', () => {
    const result = classifySubmission(
      {
        status: 201,
        body: { nfseXmlGZipB64: encoded },
        malformed: false,
      },
      dpsId,
    );

    expect(result.authorized?.accessKey).toBe(accessKey);
    expect(result.classification.outcome).toBe('authorized');
  });

  it('never authorizes a non-2xx response', () => {
    const result = classifySubmission(
      {
        status: 400,
        body: { nfseXmlGZipB64: encoded },
        malformed: false,
      },
      dpsId,
    );

    expect(result.authorized).toBeNull();
    expect(result.classification.outcome).toBe('uncertain');
  });

  it('keeps the outcome uncertain when the NFS-e carries another DPS', () => {
    const result = classifySubmission(
      { status: 201, body: { nfseXmlGZipB64: encoded }, malformed: false },
      'DPS2',
    );

    expect(result).toMatchObject({
      authorized: null,
      problem: 'dps_mismatch',
      classification: { outcome: 'uncertain', followUp: 'reconcile' },
    });
  });

  it('treats a malformed body as a transport uncertainty', () => {
    const result = classifySubmission(
      {
        status: 200,
        body: null,
        malformed: true,
      },
      dpsId,
    );

    expect(result.classification).toMatchObject({
      outcome: 'uncertain',
      category: 'transport',
    });
  });

  it('keeps access failures even with a malformed body', () => {
    const result = classifySubmission(
      {
        status: 403,
        body: null,
        malformed: true,
      },
      dpsId,
    );

    expect(result.classification.category).toBe('access');
  });
});
