import type {
  ServiceTemplate,
  ServiceTemplateFields,
} from '../service-template.types';

export const SERVICE_TEMPLATE_REPOSITORY = 'SERVICE_TEMPLATE_REPOSITORY';

export interface ServiceTemplateRepository {
  list(
    contributorId: string,
    includeInactive: boolean,
  ): Promise<ServiceTemplate[]>;
  find(id: string): Promise<ServiceTemplate | null>;
  create(
    contributorId: string,
    fields: ServiceTemplateFields,
  ): Promise<ServiceTemplate>;
  update(
    id: string,
    fields: ServiceTemplateFields,
  ): Promise<ServiceTemplate | null>;
  deactivate(id: string): Promise<ServiceTemplate | null>;
}
