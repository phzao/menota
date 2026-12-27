import { Inject, Injectable } from '@nestjs/common';

import { APP_CONFIG, APP_MODE, AppConfig } from '@config/app-config';

import {
  CURRENT_ISSUER,
  CurrentIssuer,
} from '@shared/settings/store/current-issuer';

import {
  CONTRIBUTOR_REPOSITORY,
  ContributorRepository,
} from '@modules/access/domain/ports/contributor.repository';
import { IssuerProfile } from '@modules/issuer/domain/issuer.types';

import {
  SERVICE_TEMPLATE_REPOSITORY,
  ServiceTemplateRepository,
} from '../domain/ports/service-template.repository';
import {
  SERVICE_TEMPLATE_ERROR,
  ServiceTemplate,
  ServiceTemplateError,
  ServiceTemplateFields,
  ServiceTemplateInput,
  ServiceTemplateView,
} from '../domain/service-template.types';
import {
  templateProblems,
  toServiceTemplateView,
  withIssuerDefaults,
} from '../domain/service-template-rules';

interface IssuerScope {
  issuer: IssuerProfile;
  contributorId: string;
}

@Injectable()
export class ServiceTemplateService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CURRENT_ISSUER) private readonly currentIssuer: CurrentIssuer,
    @Inject(CONTRIBUTOR_REPOSITORY)
    private readonly contributors: ContributorRepository,
    @Inject(SERVICE_TEMPLATE_REPOSITORY)
    private readonly templates: ServiceTemplateRepository,
  ) {}

  async list(includeInactive: boolean): Promise<ServiceTemplateView[]> {
    const { contributorId } = await this.scope();
    const templates = await this.templates.list(contributorId, includeInactive);
    return templates.map(toServiceTemplateView);
  }

  async get(id: string): Promise<ServiceTemplateView> {
    const scope = await this.scope();
    return toServiceTemplateView(await this.owned(id, scope));
  }

  async create(input: ServiceTemplateInput): Promise<ServiceTemplateView> {
    const scope = await this.scope();
    const fields = this.validated(input, scope.issuer);
    return toServiceTemplateView(
      await this.templates.create(scope.contributorId, fields),
    );
  }

  async update(
    id: string,
    input: ServiceTemplateInput,
  ): Promise<ServiceTemplateView> {
    const scope = await this.scope();
    await this.owned(id, scope);
    const updated = await this.templates.update(
      id,
      this.validated(input, scope.issuer),
    );
    if (!updated) {
      throw new ServiceTemplateError(SERVICE_TEMPLATE_ERROR.NOT_FOUND);
    }
    return toServiceTemplateView(updated);
  }

  async deactivate(id: string): Promise<ServiceTemplateView> {
    const scope = await this.scope();
    await this.owned(id, scope);
    const deactivated = await this.templates.deactivate(id);
    if (!deactivated) {
      throw new ServiceTemplateError(SERVICE_TEMPLATE_ERROR.NOT_FOUND);
    }
    return toServiceTemplateView(deactivated);
  }

  private validated(
    input: ServiceTemplateInput,
    issuer: IssuerProfile,
  ): ServiceTemplateFields {
    const fields = withIssuerDefaults(input, issuer);
    const problems = templateProblems(fields, issuer);
    if (problems.length > 0) {
      throw new ServiceTemplateError(SERVICE_TEMPLATE_ERROR.INVALID, problems);
    }
    return fields;
  }

  private async owned(
    id: string,
    scope: IssuerScope,
  ): Promise<ServiceTemplate> {
    const template = await this.templates.find(id);
    if (!template || template.contributorId !== scope.contributorId) {
      throw new ServiceTemplateError(SERVICE_TEMPLATE_ERROR.NOT_FOUND);
    }
    return template;
  }

  private async scope(): Promise<IssuerScope> {
    if (this.config.mode !== APP_MODE.LOCAL) {
      throw new ServiceTemplateError(
        SERVICE_TEMPLATE_ERROR.MANAGED_BY_ENVIRONMENT,
      );
    }
    const issuer = await this.currentIssuer.current();
    const contributor = issuer
      ? await this.contributors.findByDocument(issuer.document)
      : null;
    if (!issuer || !contributor) {
      throw new ServiceTemplateError(
        SERVICE_TEMPLATE_ERROR.ISSUER_NOT_CONFIGURED,
      );
    }
    return { issuer, contributorId: contributor.id };
  }
}
