import 'reflect-metadata';

import type { PipeTransform } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';

import { IssuanceController } from './issuance.controller';

interface RouteArgument {
  pipes?: PipeTransform[];
}

function bodyPipes(method: 'issue'): PipeTransform[] {
  const args: Record<string, RouteArgument> =
    Reflect.getMetadata(ROUTE_ARGS_METADATA, IssuanceController, method) ?? {};
  const key = Object.keys(args).find((name) =>
    name.startsWith(`${RouteParamtypes.BODY}:`),
  );
  return key ? (args[key].pipes ?? []) : [];
}

const oldMeEppRequest = {
  contributorId: '00000000-0000-4000-8000-000000000001',
  environment: 'restricted',
  municipalityCode: '4205407',
  contributor: {
    cnpj: '12345678000195',
    simpleNationalOption: '3',
    specialRegime: '0',
    simpleNationalTaxRegime: '1',
  },
  series: '1',
  issuedAt: '2026-12-07T12:00:00-03:00',
  competenceDate: '2026-12-07',
  applicationVersion: 'test',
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
};

describe('IssuanceController request body', () => {
  it('lets an old ME/EPP body reach the idempotency lookup', () => {
    const pipes = bodyPipes('issue');
    expect(pipes).toHaveLength(1);

    expect(() =>
      pipes[0].transform(oldMeEppRequest, { type: 'body' }),
    ).not.toThrow();
  });

  it('still rejects malformed fields before the service', () => {
    const [pipe] = bodyPipes('issue');
    const malformed = {
      ...oldMeEppRequest,
      values: { ...oldMeEppRequest.values, serviceAmount: 'one hundred' },
    };

    expect(() => pipe.transform(malformed, { type: 'body' })).toThrow();
  });
});
