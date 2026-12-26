import { sha256Hex } from '@shared/crypto/sha256';

import type { IssuanceInput, ReplacementRequest } from './issuance.types';
import { hashIssuanceRequest } from './operation-rules';

const input: IssuanceInput = {
  environment: 'restricted',
  municipalityCode: '4205407',
  contributor: {
    cnpj: '12345678000195',
    simpleNationalOption: '1',
    specialRegime: '0',
  },
  series: '1',
  issuedAt: '2026-12-07T12:00:00-03:00',
  competenceDate: '2026-12-07',
  applicationVersion: 'nfse-api-0.1',
  service: {
    providedAtMunicipalityCode: '4205407',
    nationalTaxCode: '010101',
    description: 'Synthetic service',
  },
  values: {
    serviceAmount: '100.00',
    issTaxation: '1',
    issWithheld: '1',
    totalTaxIndicator: '0',
  },
  contributorId: '00000000-0000-4000-8000-000000000001',
};

const replacement: ReplacementRequest = {
  originalOperationId: '00000000-0000-4000-8000-000000000002',
  accessKey: '1'.repeat(50),
  reasonCode: '01',
  reason: 'Synthetic replacement reason',
};

it('keeps the pre-migration issue hash stable', () => {
  expect(hashIssuanceRequest(input)).toBe(
    '4ecda09ec61c526047c5a81a9d5f8fb4295ddd000ce0538de57b05bdd9309047',
  );
});

it('keeps the pre-migration replacement hash stable', () => {
  expect(hashIssuanceRequest(input, replacement)).toBe(
    'cbfac58df3809177c3161ba529735e3f90df39fc014280f105d3ac55bb77edf6',
  );
});

it('keeps the pre-migration cancellation hash stable', () => {
  const payload = {
    operationId: '00000000-0000-4000-8000-000000000002',
    input: { reasonCode: '2', reason: 'The service was not provided' },
  };
  expect(sha256Hex(JSON.stringify(payload))).toBe(
    'c1bf2024105b92e14c4ebbfae0f465bd0420073bff55c02ae74f201a91420f67',
  );
});
