import { SETTINGS_ERROR, transmissionProblem } from './nfse-settings.port';

const production = {
  operationEnvironment: 'production' as const,
  configuration: {
    environment: 'production' as const,
    productionIssuanceEnabled: true,
  },
  clockBlocked: false,
  revocationAllowsProduction: true,
};

describe('transmission gate', () => {
  it('lets a production operation go only with everything in place', () => {
    expect(transmissionProblem(production)).toBeNull();
  });

  it('refuses when the clock is blocked, in any environment', () => {
    expect(
      transmissionProblem({
        ...production,
        operationEnvironment: 'restricted',
        configuration: {
          environment: 'restricted',
          productionIssuanceEnabled: false,
        },
        clockBlocked: true,
      }),
    ).toBe(SETTINGS_ERROR.CLOCK_OUT_OF_SYNC);
  });

  it('refuses a production operation after the installation went back to homologation', () => {
    expect(
      transmissionProblem({
        ...production,
        configuration: {
          environment: 'restricted',
          productionIssuanceEnabled: false,
        },
      }),
    ).toBe(SETTINGS_ERROR.ENVIRONMENT_CHANGED);
  });

  it('refuses when production is no longer enabled', () => {
    expect(
      transmissionProblem({
        ...production,
        configuration: {
          environment: 'production',
          productionIssuanceEnabled: false,
        },
      }),
    ).toBe(SETTINGS_ERROR.PRODUCTION_DISABLED);
  });

  it('refuses production without a current revocation check', () => {
    expect(
      transmissionProblem({ ...production, revocationAllowsProduction: false }),
    ).toBe(SETTINGS_ERROR.REVOCATION_UNVERIFIED);
  });

  it('does not need the revocation check in homologation', () => {
    expect(
      transmissionProblem({
        operationEnvironment: 'restricted',
        configuration: {
          environment: 'restricted',
          productionIssuanceEnabled: false,
        },
        clockBlocked: false,
        revocationAllowsProduction: false,
      }),
    ).toBeNull();
  });
});
