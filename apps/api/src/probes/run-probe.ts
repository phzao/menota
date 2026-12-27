import { ConfigurationError } from '../config/configuration.error';
import { ConnectivityModule } from '../modules/connectivity/connectivity.module';
import type {
  ConnectivityProber,
  ConnectivityTarget,
  ProbeResult,
} from '../modules/connectivity/domain/connectivity.types';
import { CONNECTIVITY_SERVICE } from '../modules/connectivity/domain/connectivity.types';

import { failCli, withCliContext } from './cli-context';

function configurationFailure(target: ConnectivityTarget): ProbeResult {
  return {
    service: target,
    environment:
      process.env.NFSE_ENVIRONMENT === 'production'
        ? 'production'
        : 'restricted',
    diagnostic: 'configuration_error',
    certificateAccepted: false,
    issuanceAuthorized: false,
  };
}

async function probe(
  target: ConnectivityTarget,
  value: string,
): Promise<ProbeResult> {
  try {
    return await withCliContext([ConnectivityModule], (context) => {
      const connectivity =
        context.get<ConnectivityProber>(CONNECTIVITY_SERVICE);

      return target === 'sefin'
        ? connectivity.probeSefin(value)
        : connectivity.probeMunicipality(value);
    });
  } catch (error) {
    if (error instanceof ConfigurationError)
      return configurationFailure(target);
    throw error;
  }
}

export function runProbe(
  target: ConnectivityTarget,
  value: string | undefined,
): void {
  probe(target, value ?? '')
    .then((result) => {
      process.stdout.write(`${JSON.stringify(result)}\n`);
      if (result.diagnostic !== 'authenticated_response') process.exitCode = 1;
    })
    .catch((error: unknown) => failCli('Connectivity probe failed.', error));
}
