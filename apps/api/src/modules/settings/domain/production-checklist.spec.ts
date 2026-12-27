import { REVOCATION_STATUS } from '@shared/certificate/revocation';
import { CLOCK_STATUS } from '@shared/sefin/clock';

import type { ProductionFacts } from './production-checklist';
import { confirmsDocument, productionChecklist } from './production-checklist';

const DIGEST = 'f'.repeat(64);

const GOOD_REVOCATION = {
  status: REVOCATION_STATUS.GOOD,
  checkedAt: null,
  nextUpdate: null,
  lastFailure: null,
};

const ready: ProductionFacts = {
  certificateDigest: DIGEST,
  revocation: GOOD_REVOCATION,
  productionSefinDigest: DIGEST,
  fiscalProfileComplete: true,
  clock: { status: CLOCK_STATUS.OK, skewSeconds: 1, measuredAt: null },
  numberingDecided: true,
};

describe('productionChecklist', () => {
  it('is ready only when every condition holds', () => {
    expect(productionChecklist(ready)).toMatchObject({
      ready: true,
      missing: [],
    });
  });

  it('accepts an unmeasured clock but not a blocked one', () => {
    const unknown = productionChecklist({
      ...ready,
      clock: {
        status: CLOCK_STATUS.UNKNOWN,
        skewSeconds: null,
        measuredAt: null,
      },
    });
    const blocked = productionChecklist({
      ...ready,
      clock: {
        status: CLOCK_STATUS.BLOCKED,
        skewSeconds: 300,
        measuredAt: null,
      },
    });

    expect(unknown.ready).toBe(true);
    expect(blocked.missing).toEqual(['clock_within_policy']);
  });

  it.each([
    REVOCATION_STATUS.UNCHECKED,
    REVOCATION_STATUS.STALE,
    REVOCATION_STATUS.REVOKED,
  ])('requires a good revocation check, not %s', (status) => {
    const result = productionChecklist({
      ...ready,
      revocation: { ...GOOD_REVOCATION, status },
    });

    expect(result.missing).toEqual(['certificate_not_revoked']);
  });

  it('requires the SEFIN check made with the current certificate', () => {
    const otherCertificate = productionChecklist({
      ...ready,
      productionSefinDigest: 'a'.repeat(64),
    });
    const noCertificate = productionChecklist({
      ...ready,
      certificateDigest: null,
      revocation: null,
      productionSefinDigest: null,
    });

    expect(otherCertificate.missing).toEqual(['production_sefin_confirmed']);
    expect(noCertificate.missing).toEqual([
      'certificate_valid',
      'certificate_not_revoked',
      'production_sefin_confirmed',
    ]);
  });

  it('requires the numbering decision after a restore', () => {
    expect(
      productionChecklist({ ...ready, numberingDecided: false }).missing,
    ).toEqual(['numbering_decided']);
  });

  it('requires the fiscal profile', () => {
    expect(
      productionChecklist({ ...ready, fiscalProfileComplete: false }).missing,
    ).toEqual(['fiscal_profile_complete']);
  });
});

describe('confirmsDocument', () => {
  const cnpj = { type: 'cnpj', value: '12345678000195' } as const;

  it('ignores punctuation and case', () => {
    expect(confirmsDocument(cnpj, '12.345.678/0001-95')).toBe(true);
    expect(
      confirmsDocument(
        { type: 'cnpj', value: 'AB345678000195' },
        'ab.345.678/0001-95',
      ),
    ).toBe(true);
  });

  it('refuses another or an empty document', () => {
    expect(confirmsDocument(cnpj, '11222333000181')).toBe(false);
    expect(confirmsDocument(cnpj, '')).toBe(false);
  });
});
