import type { NfseEnvironment } from './app-config';
import { ConfigurationError } from './configuration.error';

export type NfseService = 'sefin' | 'parameters';

const officialEndpoints: Record<
  NfseEnvironment,
  Record<NfseService, string>
> = {
  restricted: {
    sefin: 'https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional/',
    parameters: 'https://adn.producaorestrita.nfse.gov.br/parametrizacao/',
  },
  production: {
    sefin: 'https://sefin.nfse.gov.br/v2/',
    parameters: 'https://adn.nfse.gov.br/parametrizacao/',
  },
};

export function resolveOfficialUrl(input: {
  environment: NfseEnvironment;
  service: NfseService;
  override: string | undefined;
}): URL {
  const official = new URL(officialEndpoints[input.environment][input.service]);
  const url = new URL(input.override ?? official.href);

  const isOfficialHost =
    url.protocol === 'https:' &&
    url.hostname === official.hostname &&
    !url.port &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash;

  if (!isOfficialHost) {
    throw new ConfigurationError(
      'Only the official HTTPS host for the selected environment is allowed',
    );
  }

  const pathname = url.pathname.endsWith('/')
    ? url.pathname
    : `${url.pathname}/`;

  if (
    input.environment === 'production' &&
    input.service === 'sefin' &&
    pathname !== official.pathname
  ) {
    throw new ConfigurationError(
      'Production SEFIN requires the official v2 endpoint',
    );
  }

  return new URL(pathname, url.origin);
}
