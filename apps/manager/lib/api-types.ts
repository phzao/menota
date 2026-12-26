export type AppMode = 'local' | 'server';
export type NfseEnvironment = 'restricted' | 'production';

export interface FederalDocument {
  type: 'cpf' | 'cnpj';
  value: string;
}

export interface IssuerProfile {
  document: FederalDocument;
  municipalityCode: string;
  municipalRegistration: string | null;
  simpleNationalOption: string;
  specialRegime: string;
  simpleNationalTaxRegime: string | null;
}

export interface CertificateDetails {
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  digest: string;
  warnings: string[];
}

export interface SettingsView {
  mode: AppMode;
  editable: boolean;
  environment: NfseEnvironment;
  issuer: IssuerProfile | null;
  contributorId: string | null;
  issuerDocumentLocked: boolean;
  dpsSeries: string;
  certificate: CertificateDetails | null;
  production: { enabled: boolean; enabledAt: string | null };
}

export type RevocationStatus = 'unchecked' | 'good' | 'revoked' | 'stale';

export interface RevocationAssessment {
  status: RevocationStatus;
  checkedAt: string | null;
  nextUpdate: string | null;
  lastFailure: unknown;
}

export type ClockStatus = 'unknown' | 'ok' | 'warning' | 'blocked';

export interface ClockAssessment {
  status: ClockStatus;
  skewSeconds: number | null;
  measuredAt: string | null;
}

export type ProductionCondition =
  | 'certificate_valid'
  | 'certificate_not_revoked'
  | 'production_sefin_confirmed'
  | 'fiscal_profile_complete'
  | 'clock_within_policy'
  | 'numbering_decided';

export interface ProductionChecklist {
  ready: boolean;
  conditions: Record<ProductionCondition, boolean>;
  missing: ProductionCondition[];
}

export interface LocalStatus {
  settings: SettingsView;
  certificateProblem: string | null;
  revocation: RevocationAssessment | null;
  clock: ClockAssessment;
  productionSefinCheckedAt: string | null;
  productionChecklist: ProductionChecklist;
  backup: { lastManualBackupAt: string | null };
  restore: RestoreInfo | null;
}

export interface EnvironmentChangeResult extends LocalStatus {
  pendingTransmissions: { issuances: number; events: number } | null;
}

export interface RestoreInfo {
  restoredAt: string;
  backupCreatedAt: string;
  numberingDecision: string | null;
  decidedSeries: string | null;
  decidedAt: string | null;
}

export interface RestoreSummary {
  backupCreatedAt: string;
  normalizedOperations: number;
  normalizedEvents: number;
  certificateMissing: boolean;
  restartScheduled: boolean;
}

export interface ServiceTemplate {
  id: string;
  name: string;
  nationalTaxCode: string;
  nbs: string | null;
  description: string;
  providedAtMunicipalityCode: string;
  issTaxation: string;
  issWithheld: string;
  totalTaxPercentage: string | null;
  totalTaxIndicator: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ValidationDetail {
  path: string;
  code: string;
  message: string;
}

export type OperationState =
  | 'allocated'
  | 'signed'
  | 'submitting'
  | 'authorized'
  | 'rejected'
  | 'uncertain'
  | 'needs_attention'
  | 'discarded';

export type ListedStatus = OperationState | 'cancelled';

export interface OperationSummary {
  takerDocument: string | null;
  takerName: string | null;
  serviceAmount: string | null;
  issuedAt: string | null;
  serviceDescription: string | null;
}

export interface OperationView {
  id: string;
  state: OperationState;
  dpsId: string;
  layout: string;
  replacesOperationId: string | null;
  accessKey: string | null;
  category: string | null;
  governmentCode: string | null;
  reconciliationCount: number;
  discardReason: string | null;
  environment: NfseEnvironment;
  nfseNumber: string | null;
  signingCertificateDigest: string | null;
  summary: OperationSummary;
  cancellation: { eventId: string; state: string } | null;
  updatedAt: string;
}

export type SubstitutionStatus =
  'conflict' | 'awaiting_confirmation' | 'replaced' | 'in_progress' | 'free';

export interface SubstitutionGroup {
  originalOperationId: string;
  originalCancellation: string | null;
  status: SubstitutionStatus;
  substitutions: {
    id: string;
    state: string;
    unconfirmedRejection: boolean;
    cancellation: string | null;
  }[];
}

export interface OperationSituation {
  manualRejection: 'unconfirmed' | 'confirmed' | null;
  substitutionGroups: SubstitutionGroup[];
}

export interface OperationListItem extends OperationView {
  status: ListedStatus;
}

export interface OperationPage {
  items: OperationListItem[];
  page: number;
  pageSize: number;
  total: number;
}

export interface SimilarOperations {
  windowHours: number;
  items: OperationListItem[];
}

export interface AttemptView {
  attemptNumber: number;
  startedAt: string;
  finishedAt: string | null;
  httpStatus: number | null;
  governmentCode: string | null;
  outcome: string | null;
  category: string | null;
  followUp: string | null;
}

export type EventState =
  | 'pending'
  | 'signed'
  | 'submitting'
  | 'accepted'
  | 'uncertain'
  | 'needs_attention'
  | 'discarded';

export interface EventView {
  id: string;
  operationId: string;
  state: EventState;
  type: string;
  reconciliationCount: number;
  discardReason: string | null;
  signingCertificateDigest: string | null;
  updatedAt: string;
}

export interface PendingReconciliation {
  operations: OperationView[];
  events: EventView[];
  skipped: Record<string, number>;
  interruptedBy: string | null;
}

export interface ApiKeyListItem {
  keyId: string;
  permissions: string[];
  isOperator: boolean;
  createdAt: string;
  revokedAt: string | null;
}

export interface IssuedApiKey {
  profile: string;
  apiKey: string;
}

export interface CertificateCheck {
  certificateProblem: string | null;
  sefin: {
    environment: NfseEnvironment;
    accepted: boolean;
    diagnostic: string;
  } | null;
  revocation: RevocationAssessment | null;
}
