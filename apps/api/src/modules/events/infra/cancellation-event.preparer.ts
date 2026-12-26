import { dirname, join } from 'node:path';

import { Inject, Injectable } from '@nestjs/common';

import { sha256Hex } from '@shared/crypto/sha256';
import { NfseSnapshot } from '@shared/settings/nfse-settings.port';
import { formatBrazilDateTime } from '@shared/time/brazil-time';
import {
  signAfterElement,
  SigningMaterial,
  verifySignedElement,
  XmlSignatureError,
} from '@shared/xml/xml-signature';

import {
  eventSchemaFileName,
  layoutForSchemaPath,
  LayoutVersion,
  layoutVersion,
} from '@modules/dps/domain/layout';
import {
  DPS_SCHEMA_VALIDATOR,
  DpsSchemaValidator,
} from '@modules/dps/domain/ports/dps-schema-validator';

import {
  buildCancellationRequestXml,
  CANCELLATION_SIGNED_ELEMENT,
} from '../domain/cancellation-xml';
import { EVENT_ERROR, EventError } from '../domain/event-error';
import {
  CancellationPreparation,
  EventPreparer,
  PreparedEvent,
} from '../domain/ports/event-preparer';

const MAX_EVENT_XML_BYTES = 1_048_576;

@Injectable()
export class CancellationEventPreparer implements EventPreparer {
  constructor(
    @Inject(DPS_SCHEMA_VALIDATOR)
    private readonly validator: DpsSchemaValidator,
  ) {}

  async prepare(
    input: CancellationPreparation,
    snapshot: NfseSnapshot,
  ): Promise<PreparedEvent> {
    const { schemaPath, version } = this.activeEventLayout(
      snapshot.dpsSchemaPath,
    );

    const xml = buildCancellationRequestXml({
      accessKey: input.accessKey,
      author: input.author,
      environment: snapshot.environment,
      layoutVersion: version,
      reason: input.reason,
      eventTime: formatBrazilDateTime(new Date()),
    });
    await this.validator.validate(xml, schemaPath);

    const signedXml = this.sign(xml, snapshot.certificate);
    await this.validator.validate(signedXml, schemaPath);

    return { signedXml, sha256: sha256Hex(signedXml) };
  }

  private activeEventLayout(dpsSchemaPath: string): {
    schemaPath: string;
    version: LayoutVersion;
  } {
    const profile = layoutForSchemaPath(dpsSchemaPath);
    if (!profile) throw new EventError(EVENT_ERROR.NOT_READY);

    const version = layoutVersion(profile);
    return {
      schemaPath: join(dirname(dpsSchemaPath), eventSchemaFileName(version)),
      version,
    };
  }

  private sign(xml: string, material: SigningMaterial): string {
    try {
      const signed = signAfterElement({
        xml,
        signedElement: CANCELLATION_SIGNED_ELEMENT,
        material,
      });

      verifySignedElement({
        xml: signed,
        signedElement: CANCELLATION_SIGNED_ELEMENT,
        certificatePem: material.certificatePem,
        maxBytes: MAX_EVENT_XML_BYTES,
      });

      return signed;
    } catch (error) {
      if (error instanceof XmlSignatureError) {
        throw new EventError(EVENT_ERROR.DOCUMENT_INVALID);
      }
      throw error;
    }
  }
}
