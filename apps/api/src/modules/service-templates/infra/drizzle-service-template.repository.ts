import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';

import { DatabaseConnection } from '@shared/db/database.module';
import { isUniqueViolation } from '@shared/db/postgres-errors';
import { nfseServiceTemplates } from '@shared/db/schema';
import {
  DATA_INTEGRITY_ERROR,
  DataIntegrityError,
} from '@shared/errors/data-integrity.error';

import {
  ISS_TAXATION_CODES,
  ISS_WITHHOLDING_CODES,
  NO_TAX_TOTAL_INDICATOR,
} from '@modules/dps/domain/dps.constants';

import { ServiceTemplateRepository } from '../domain/ports/service-template.repository';
import {
  SERVICE_TEMPLATE_ERROR,
  ServiceTemplate,
  ServiceTemplateError,
  ServiceTemplateFields,
} from '../domain/service-template.types';

const ACTIVE_NAME_INDEX = 'nfse_service_template_active_name';

type TemplateRow = typeof nfseServiceTemplates.$inferSelect;

function oneOf<T extends string>(allowed: readonly T[], value: string): T {
  const match = allowed.find((candidate) => candidate === value);
  if (!match) {
    throw new DataIntegrityError(
      DATA_INTEGRITY_ERROR.UNKNOWN_PERSISTED_TEMPLATE_CODE,
    );
  }
  return match;
}

function toTemplate(row: TemplateRow): ServiceTemplate {
  return {
    id: row.id,
    contributorId: row.contributorId,
    name: row.name,
    nationalTaxCode: row.nationalTaxCode,
    nbs: row.nbs,
    description: row.description,
    providedAtMunicipalityCode: row.providedAtMunicipalityCode,
    issTaxation: oneOf(ISS_TAXATION_CODES, row.issTaxation),
    issWithheld: oneOf(ISS_WITHHOLDING_CODES, row.issWithheld),
    totalTaxPercentage: row.totalTaxPercentage,
    totalTaxIndicator:
      row.totalTaxIndicator === null
        ? null
        : oneOf([NO_TAX_TOTAL_INDICATOR] as const, row.totalTaxIndicator),
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function nameTaken(error: unknown): never {
  if (isUniqueViolation(error, ACTIVE_NAME_INDEX)) {
    throw new ServiceTemplateError(SERVICE_TEMPLATE_ERROR.NAME_TAKEN);
  }
  throw error;
}

@Injectable()
export class DrizzleServiceTemplateRepository implements ServiceTemplateRepository {
  constructor(private readonly connection: DatabaseConnection) {}

  async list(
    contributorId: string,
    includeInactive: boolean,
  ): Promise<ServiceTemplate[]> {
    const rows = await this.connection.db
      .select()
      .from(nfseServiceTemplates)
      .where(
        and(
          eq(nfseServiceTemplates.contributorId, contributorId),
          includeInactive ? undefined : eq(nfseServiceTemplates.active, true),
        ),
      )
      .orderBy(asc(nfseServiceTemplates.name));
    return rows.map(toTemplate);
  }

  async find(id: string): Promise<ServiceTemplate | null> {
    const rows = await this.connection.db
      .select()
      .from(nfseServiceTemplates)
      .where(eq(nfseServiceTemplates.id, id))
      .limit(1);
    return rows[0] ? toTemplate(rows[0]) : null;
  }

  async create(
    contributorId: string,
    fields: ServiceTemplateFields,
  ): Promise<ServiceTemplate> {
    try {
      const [row] = await this.connection.db
        .insert(nfseServiceTemplates)
        .values({ ...fields, contributorId })
        .returning();
      return toTemplate(row);
    } catch (error) {
      return nameTaken(error);
    }
  }

  async update(
    id: string,
    fields: ServiceTemplateFields,
  ): Promise<ServiceTemplate | null> {
    try {
      const [row] = await this.connection.db
        .update(nfseServiceTemplates)
        .set({ ...fields, updatedAt: sql`clock_timestamp()` })
        .where(eq(nfseServiceTemplates.id, id))
        .returning();
      return row ? toTemplate(row) : null;
    } catch (error) {
      return nameTaken(error);
    }
  }

  async deactivate(id: string): Promise<ServiceTemplate | null> {
    const [row] = await this.connection.db
      .update(nfseServiceTemplates)
      .set({ active: false, updatedAt: sql`clock_timestamp()` })
      .where(eq(nfseServiceTemplates.id, id))
      .returning();
    return row ? toTemplate(row) : null;
  }
}
