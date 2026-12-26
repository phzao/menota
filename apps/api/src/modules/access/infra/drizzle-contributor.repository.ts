import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { DatabaseConnection } from '@shared/db/database.module';
import { nfseContributors } from '@shared/db/schema';
import { FederalDocument } from '@shared/fiscal/federal-document';

import { Contributor } from '../domain/access.types';
import { ContributorRepository } from '../domain/ports/contributor.repository';

@Injectable()
export class DrizzleContributorRepository implements ContributorRepository {
  constructor(private readonly connection: DatabaseConnection) {}

  async findById(id: string): Promise<Contributor | null> {
    const rows = await this.connection.db
      .select({
        id: nfseContributors.id,
        value: nfseContributors.document,
        type: nfseContributors.documentType,
      })
      .from(nfseContributors)
      .where(eq(nfseContributors.id, id))
      .limit(1);

    const result = rows[0];
    return result
      ? { id: result.id, document: { type: result.type, value: result.value } }
      : null;
  }

  async findByDocument(document: FederalDocument): Promise<Contributor | null> {
    const rows = await this.connection.db
      .select({
        id: nfseContributors.id,
        value: nfseContributors.document,
        type: nfseContributors.documentType,
      })
      .from(nfseContributors)
      .where(eq(nfseContributors.document, document.value))
      .limit(1);

    const result = rows[0];
    return result
      ? { id: result.id, document: { type: result.type, value: result.value } }
      : null;
  }

  async upsertByDocument(document: FederalDocument): Promise<Contributor> {
    const rows = await this.connection.db
      .insert(nfseContributors)
      .values({ document: document.value, documentType: document.type })
      .onConflictDoUpdate({
        target: nfseContributors.document,
        set: { documentType: document.type },
      })
      .returning({
        id: nfseContributors.id,
        value: nfseContributors.document,
        type: nfseContributors.documentType,
      });

    const result = rows[0];
    return {
      id: result.id,
      document: { type: result.type, value: result.value },
    };
  }
}
