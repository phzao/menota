import { Inject, Injectable } from '@nestjs/common';

import {
  CURRENT_ISSUER,
  CurrentIssuer,
} from '@shared/settings/store/current-issuer';

import {
  CONTRIBUTOR_REPOSITORY,
  ContributorRepository,
} from '@modules/access/domain/ports/contributor.repository';

import {
  ISSUER_PROFILE_ERROR,
  IssuerProfile,
  IssuerProfileError,
} from '../domain/issuer.types';
import { isSameIssuer } from '../domain/issuer-rules';
import { IssuerProfileProvider } from '../domain/ports/issuer-profile.provider';

@Injectable()
export class ConfiguredIssuerProfileProvider implements IssuerProfileProvider {
  constructor(
    @Inject(CURRENT_ISSUER) private readonly issuer: CurrentIssuer,
    @Inject(CONTRIBUTOR_REPOSITORY)
    private readonly contributors: ContributorRepository,
  ) {}

  async resolve(contributorId: string): Promise<IssuerProfile> {
    const profile = await this.issuer.current();
    if (!profile) {
      throw new IssuerProfileError(ISSUER_PROFILE_ERROR.NOT_CONFIGURED);
    }

    const contributor = await this.contributors.findById(contributorId);
    if (!contributor || !isSameIssuer(contributor.document, profile)) {
      throw new IssuerProfileError(ISSUER_PROFILE_ERROR.NOT_CONFIGURED);
    }

    return profile;
  }
}
