import type { SQL } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type { NfseEnvironment } from '../../../config/app-config';
import {
  API_KEY_KIND,
  INTEGRATION_PERMISSIONS,
} from '../../access/permissions';
import { DEFAULT_DPS_SERIES } from '../../fiscal/dps-series';
import type { FederalDocumentType } from '../../fiscal/federal-document';
import { FEDERAL_DOCUMENT_TYPE } from '../../fiscal/federal-document';
import { SERVICE_TEMPLATE_NAME_LENGTH } from '../../fiscal/service-template-limits';
import { DISCARDED_STATE } from '../../operations/discard';

export const IDEMPOTENCY_CONSTRAINT = 'nfse_operation_idempotency_unique';

const DIGEST_LENGTH = 64;
export const SUMMARY_DESCRIPTION_LENGTH = 200;
const DISCARD_REASON_LENGTH = 32;

export function notDiscarded(state: AnyPgColumn): SQL {
  return sql`${state} <> ${sql.raw(`'${DISCARDED_STATE}'`)}`;
}

export const nfseContributors = pgTable('nfse_contributors', {
  id: uuid('id').primaryKey().defaultRandom(),
  document: varchar('document', { length: 14 }).notNull().unique(),
  documentType: varchar('document_type', { length: 4 })
    .$type<FederalDocumentType>()
    .notNull()
    .default(FEDERAL_DOCUMENT_TYPE.CNPJ),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
});

export const nfseApiKeys = pgTable(
  'nfse_api_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    keyId: varchar('key_id', { length: 40 }).notNull().unique(),
    secretMac: varchar('secret_mac', { length: 64 }).notNull(),
    secretVersion: varchar('secret_version', { length: 30 }).notNull(),
    kind: varchar('kind', { length: 16 })
      .notNull()
      .default(API_KEY_KIND.INTEGRATION),
    contributorIds: jsonb('contributor_ids').$type<string[]>().notNull(),
    permissions: jsonb('permissions')
      .$type<string[]>()
      .notNull()
      .default([...INTEGRATION_PERMISSIONS]),
    isOperator: boolean('is_operator').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('nfse_api_key_single_panel')
      .on(table.kind)
      .where(sql`${table.kind} = ${sql.raw(`'${API_KEY_KIND.PANEL}'`)}`),
  ],
);

export const nfseSharedCounters = pgTable(
  'nfse_dps_counters',
  {
    contributorId: uuid('contributor_id').notNull(),
    series: varchar('series', { length: 5 }).notNull(),
    nextNumber: bigint('next_number', { mode: 'bigint' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.contributorId, table.series] })],
);

export const nfseEnvironmentCounters = pgTable(
  'nfse_dps_environment_counters',
  {
    contributorId: uuid('contributor_id').notNull(),
    environment: varchar('environment', { length: 15 })
      .$type<NfseEnvironment>()
      .notNull(),
    series: varchar('series', { length: 5 }).notNull(),
    nextNumber: bigint('next_number', { mode: 'bigint' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'nfse_dps_environment_counters_pk',
      columns: [table.contributorId, table.environment, table.series],
    }),
  ],
);

export const nfseOperations = pgTable(
  'nfse_operations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contributorId: uuid('contributor_id').notNull(),
    apiKeyId: uuid('api_key_id').notNull(),
    clientIdempotencyKey: varchar('client_idempotency_key', {
      length: 128,
    }).notNull(),
    requestSha256: varchar('request_sha256', { length: 64 }).notNull(),
    originalRequestSha256: varchar('original_request_sha256', { length: 80 }),
    replacesOperationId: uuid('replaces_operation_id'),
    series: varchar('series', { length: 5 }).notNull(),
    dpsNumber: varchar('dps_number', { length: 15 }).notNull(),
    dpsId: varchar('dps_id', { length: 60 }).notNull(),
    layout: varchar('layout', { length: 80 }).notNull(),
    environment: varchar('environment', { length: 15 }).notNull(),
    state: varchar('state', { length: 25 }).notNull(),
    signedXml: text('signed_xml'),
    signedXmlSha256: varchar('signed_xml_sha256', { length: 64 }),
    transmitCertificateDigest: varchar('transmit_certificate_digest', {
      length: DIGEST_LENGTH,
    }),
    discardReason: varchar('discard_reason', {
      length: DISCARD_REASON_LENGTH,
    }),
    nfseXml: text('nfse_xml'),
    nfseAccessKey: varchar('nfse_access_key', { length: 60 }),
    takerDocument: varchar('taker_document', { length: 14 }),
    takerName: varchar('taker_name', { length: 300 }),
    serviceAmount: numeric('service_amount', { precision: 15, scale: 2 }),
    issuedAt: timestamp('issued_at', { withTimezone: true, mode: 'date' }),
    serviceDescription: varchar('service_description', {
      length: SUMMARY_DESCRIPTION_LENGTH,
    }),
    nfseNumber: varchar('nfse_number', { length: 20 }),
    governmentCode: varchar('government_code', { length: 60 }),
    lastCategory: varchar('last_category', { length: 30 }),
    attemptNumber: integer('attempt_number').notNull(),
    leaseOwner: uuid('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    reconciliationCount: integer('reconciliation_count').notNull(),
    nextReconciliationAt: timestamp('next_reconciliation_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex(IDEMPOTENCY_CONSTRAINT).on(
      table.apiKeyId,
      table.clientIdempotencyKey,
    ),
    uniqueIndex('nfse_operation_environment_dps_unique').on(
      table.environment,
      table.dpsId,
    ),
    uniqueIndex('nfse_operation_replaces_unique')
      .on(table.replacesOperationId)
      .where(
        sql`${table.replacesOperationId} IS NOT NULL AND ${table.state} NOT IN ('discarded', 'rejected', 'authorized')`,
      ),
    index('nfse_operation_contributor_issued_at').on(
      table.contributorId,
      table.issuedAt,
    ),
    index('nfse_operation_contributor_taker').on(
      table.contributorId,
      table.takerDocument,
    ),
  ],
);

export const nfseAttempts = pgTable(
  'nfse_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    operationId: uuid('operation_id').notNull(),
    apiKeyId: uuid('api_key_id').notNull(),
    attemptNumber: integer('attempt_number').notNull(),
    owner: uuid('owner').notNull(),
    httpStatus: integer('http_status'),
    governmentCode: varchar('government_code', { length: 60 }),
    outcome: varchar('outcome', { length: 25 }),
    category: varchar('category', { length: 25 }),
    followUp: varchar('follow_up', { length: 25 }),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    uniqueIndex('nfse_attempt_number_unique').on(
      table.operationId,
      table.attemptNumber,
    ),
  ],
);

export const nfseResolutions = pgTable(
  'nfse_resolutions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    operationId: uuid('operation_id').notNull(),
    eventId: uuid('event_id'),
    apiKeyId: uuid('api_key_id').notNull(),
    outcome: varchar('outcome', { length: 25 }).notNull(),
    evidence: text('evidence').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('nfse_resolution_operation').on(table.operationId),
    index('nfse_resolution_event').on(table.eventId),
  ],
);

export const nfseEvents = pgTable(
  'nfse_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    operationId: uuid('operation_id').notNull(),
    contributorId: uuid('contributor_id').notNull(),
    apiKeyId: uuid('api_key_id').notNull(),
    accessKey: varchar('access_key', { length: 60 }).notNull(),
    eventType: varchar('event_type', { length: 6 }).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    state: varchar('state', { length: 25 }).notNull(),
    signedXml: text('signed_xml'),
    signedXmlHash: varchar('signed_xml_hash', { length: 64 }),
    transmitCertificateDigest: varchar('transmit_certificate_digest', {
      length: DIGEST_LENGTH,
    }),
    discardReason: varchar('discard_reason', {
      length: DISCARD_REASON_LENGTH,
    }),
    eventXml: text('event_xml'),
    attemptNumber: integer('attempt_number').notNull(),
    leaseOwner: uuid('lease_owner'),
    leaseExpiresAt: timestamp('lease_expires_at', {
      withTimezone: true,
      mode: 'date',
    }),
    reconciliationCount: integer('reconciliation_count').notNull(),
    nextReconciliationAt: timestamp('next_reconciliation_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('nfse_event_active_operation_type_unique')
      .on(table.operationId, table.eventType)
      .where(notDiscarded(table.state)),
    uniqueIndex('nfse_event_api_key_idempotency_unique').on(
      table.apiKeyId,
      table.idempotencyKey,
    ),
  ],
);

export const SETTINGS_ROW_ID = 1;
const DPS_SERIES_LENGTH = 5;

export const nfseSettings = pgTable(
  'nfse_settings',
  {
    id: smallint('id').primaryKey().default(SETTINGS_ROW_ID),
    issuerProfile: jsonb('issuer_profile').$type<Record<string, unknown>>(),
    environment: varchar('environment', { length: 15 })
      .$type<NfseEnvironment>()
      .notNull()
      .default('restricted'),
    productionEnabledAt: timestamp('production_enabled_at', {
      withTimezone: true,
      mode: 'date',
    }),
    productionEnabledBy: uuid('production_enabled_by'),
    productionSefinDigest: varchar('production_sefin_digest', {
      length: DIGEST_LENGTH,
    }),
    productionSefinCheckedAt: timestamp('production_sefin_checked_at', {
      withTimezone: true,
      mode: 'date',
    }),
    certificateFile: varchar('certificate_file', { length: 64 }),
    certificatePasswordSealed: text('certificate_password_sealed'),
    certificateDigest: varchar('certificate_digest', { length: DIGEST_LENGTH }),
    certificateSubject: text('certificate_subject'),
    certificateIssuer: text('certificate_issuer'),
    certificateValidFrom: timestamp('certificate_valid_from', {
      withTimezone: true,
      mode: 'date',
    }),
    certificateValidTo: timestamp('certificate_valid_to', {
      withTimezone: true,
      mode: 'date',
    }),
    certificateSavedAt: timestamp('certificate_saved_at', {
      withTimezone: true,
      mode: 'date',
    }),
    revocationState: jsonb('revocation_state').$type<Record<string, unknown>>(),
    lastManualBackupAt: timestamp('last_manual_backup_at', {
      withTimezone: true,
      mode: 'date',
    }),
    dpsSeries: varchar('dps_series', { length: DPS_SERIES_LENGTH })
      .notNull()
      .default(DEFAULT_DPS_SERIES),
    configurationRevision: uuid('configuration_revision')
      .notNull()
      .defaultRandom(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'nfse_settings_single_row',
      sql`${table.id} = ${sql.raw(String(SETTINGS_ROW_ID))}`,
    ),
  ],
);

const NATIONAL_TAX_CODE_LENGTH = 6;
const NBS_LENGTH = 9;
const SERVICE_DESCRIPTION_LENGTH = 2000;
const IBGE_CODE_LENGTH = 7;
const SINGLE_CODE_LENGTH = 1;
const TAX_PERCENTAGE_LENGTH = 5;

export const nfseServiceTemplates = pgTable(
  'nfse_service_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contributorId: uuid('contributor_id').notNull(),
    name: varchar('name', { length: SERVICE_TEMPLATE_NAME_LENGTH }).notNull(),
    nationalTaxCode: varchar('national_tax_code', {
      length: NATIONAL_TAX_CODE_LENGTH,
    }).notNull(),
    nbs: varchar('nbs', { length: NBS_LENGTH }),
    description: varchar('description', {
      length: SERVICE_DESCRIPTION_LENGTH,
    }).notNull(),
    providedAtMunicipalityCode: varchar('provided_at_municipality_code', {
      length: IBGE_CODE_LENGTH,
    }).notNull(),
    issTaxation: varchar('iss_taxation', {
      length: SINGLE_CODE_LENGTH,
    }).notNull(),
    issWithheld: varchar('iss_withheld', {
      length: SINGLE_CODE_LENGTH,
    }).notNull(),
    totalTaxPercentage: varchar('total_tax_percentage', {
      length: TAX_PERCENTAGE_LENGTH,
    }),
    totalTaxIndicator: varchar('total_tax_indicator', {
      length: SINGLE_CODE_LENGTH,
    }),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('nfse_service_template_contributor').on(table.contributorId),
    uniqueIndex('nfse_service_template_active_name')
      .on(table.contributorId, table.name)
      .where(sql`${table.active}`),
  ],
);

const NUMBERING_DECISION_LENGTH = 16;

export const nfseRestores = pgTable('nfse_restores', {
  id: uuid('id').primaryKey().defaultRandom(),
  restoredAt: timestamp('restored_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  backupCreatedAt: timestamp('backup_created_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull(),
  numberingDecision: varchar('numbering_decision', {
    length: NUMBERING_DECISION_LENGTH,
  }),
  decidedSeries: varchar('decided_series', { length: DPS_SERIES_LENGTH }),
  decidedAt: timestamp('decided_at', { withTimezone: true, mode: 'date' }),
  decidedBy: uuid('decided_by'),
});
