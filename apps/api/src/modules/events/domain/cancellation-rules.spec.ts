import { sha256Hex } from '@shared/crypto/sha256';

import { ISSUANCE_STATE } from '@modules/issuance/domain/issuance.types';

import {
  cancellableAccessKey,
  cancellationRequestHash,
  isSignedEventIntact,
  legacyCancellationRequestHash,
} from './cancellation-rules';

const ALPHANUMERIC_KEY =
  '420540722' + '12ABC34501DE35' + '0000000000000012612000' + '0ABC' + '7';

const request = {
  operationId: '00000000-0000-4000-8000-000000000002',
  input: { reasonCode: '2' as const, reason: 'The service was not provided' },
  author: { type: 'cnpj' as const, value: '12345678000195' },
};

describe('cancellableAccessKey', () => {
  it('returns the v1.02 alphanumeric key of an authorized NFS-e', () => {
    expect(
      cancellableAccessKey({
        state: ISSUANCE_STATE.AUTHORIZED,
        nfseAccessKey: ALPHANUMERIC_KEY,
      }),
    ).toBe(ALPHANUMERIC_KEY);
  });

  it('refuses operations that are not authorized or have no valid key', () => {
    expect(
      cancellableAccessKey({
        state: ISSUANCE_STATE.UNCERTAIN,
        nfseAccessKey: ALPHANUMERIC_KEY,
      }),
    ).toBeNull();
    expect(
      cancellableAccessKey({
        state: ISSUANCE_STATE.AUTHORIZED,
        nfseAccessKey: null,
      }),
    ).toBeNull();
    expect(
      cancellableAccessKey({
        state: ISSUANCE_STATE.AUTHORIZED,
        nfseAccessKey: 'invalid',
      }),
    ).toBeNull();
  });
});

describe('cancellation request hashes', () => {
  it('keeps the pre-migration hash stable', () => {
    expect(legacyCancellationRequestHash(request)).toBe(
      'c1bf2024105b92e14c4ebbfae0f465bd0420073bff55c02ae74f201a91420f67',
    );
  });

  it('keeps the current hash, which includes the author, stable', () => {
    expect(cancellationRequestHash(request)).toBe(
      '16ed728c4b74ed02ed4fa3a97d2d4fc063dc058e4074bd2f0707a6d6667d609b',
    );
  });
});

describe('isSignedEventIntact', () => {
  it('compares the stored hash with the signed XML', () => {
    const signedXml = '<signed/>';
    expect(
      isSignedEventIntact({ signedXml, signedXmlHash: sha256Hex(signedXml) }),
    ).toBe(true);
    expect(isSignedEventIntact({ signedXml, signedXmlHash: 'other' })).toBe(
      false,
    );
  });
});
