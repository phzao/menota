import { Inject, Injectable } from '@nestjs/common';

import { validationDetails } from '@shared/errors/validation-details';

import { KeyIdentity } from '@modules/access/domain/access.types';
import {
  SERVICE_TEMPLATE_REPOSITORY,
  ServiceTemplateRepository,
} from '@modules/service-templates/domain/ports/service-template.repository';
import { applyServiceTemplate } from '@modules/service-templates/domain/service-template-rules';

import {
  ISSUANCE_ERROR,
  IssuanceError,
  IssuanceInput,
  issuanceInputSchema,
  IssuanceRequest,
} from '../domain/issuance.types';

@Injectable()
export class IssuanceRequestResolver {
  constructor(
    @Inject(SERVICE_TEMPLATE_REPOSITORY)
    private readonly templates: ServiceTemplateRepository,
  ) {}

  async resolve(
    request: IssuanceRequest,
    identity: KeyIdentity,
  ): Promise<IssuanceInput> {
    const { serviceTemplateUpdatedAt, ...templateRequest } = request;
    const candidate = templateRequest.serviceTemplateId
      ? applyServiceTemplate(
          templateRequest,
          await this.template(
            templateRequest,
            identity,
            serviceTemplateUpdatedAt,
          ),
        )
      : templateRequest;

    const parsed = issuanceInputSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new IssuanceError(
        ISSUANCE_ERROR.INVALID_INPUT,
        validationDetails(parsed.error),
      );
    }
    return parsed.data;
  }

  private async template(
    request: Omit<IssuanceRequest, 'serviceTemplateUpdatedAt'>,
    identity: KeyIdentity,
    expectedUpdatedAt: string | undefined,
  ) {
    const template = request.serviceTemplateId
      ? await this.templates.find(request.serviceTemplateId)
      : null;
    const usable =
      template !== null &&
      template.active &&
      template.contributorId === request.contributorId &&
      identity.contributorIds.includes(template.contributorId);
    if (!usable) {
      throw new IssuanceError(ISSUANCE_ERROR.SERVICE_TEMPLATE_UNAVAILABLE);
    }
    if (
      expectedUpdatedAt !== undefined &&
      template.updatedAt.getTime() !== new Date(expectedUpdatedAt).getTime()
    ) {
      throw new IssuanceError(ISSUANCE_ERROR.SERVICE_TEMPLATE_CHANGED);
    }
    return template;
  }
}
