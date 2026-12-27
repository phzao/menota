import type { FederalDocument } from '@shared/fiscal/federal-document';

import type { Contributor } from '../access.types';

export const CONTRIBUTOR_REPOSITORY = 'CONTRIBUTOR_REPOSITORY';

export interface ContributorRepository {
  findById(id: string): Promise<Contributor | null>;
  findByDocument(document: FederalDocument): Promise<Contributor | null>;
  upsertByDocument(document: FederalDocument): Promise<Contributor>;
}
