import { Injectable } from '@nestjs/common';

import {
  signAfterElement,
  SigningMaterial,
  verifySignedElement,
  XmlSignatureError,
} from '@shared/xml/xml-signature';

import { DPS_ERROR, DpsError } from '../domain/dps.types';
import { MAX_DPS_XML_BYTES } from '../domain/layout';
import { DpsSigner } from '../domain/ports/dps-signer';

const SIGNED_ELEMENT = 'infDPS';

@Injectable()
export class XmldsigDpsSigner implements DpsSigner {
  sign(xml: string, material: SigningMaterial): string {
    try {
      const signed = signAfterElement({
        xml,
        signedElement: SIGNED_ELEMENT,
        material,
      });

      verifySignedElement({
        xml: signed,
        signedElement: SIGNED_ELEMENT,
        certificatePem: material.certificatePem,
        maxBytes: MAX_DPS_XML_BYTES,
      });

      return signed;
    } catch (error) {
      if (error instanceof XmlSignatureError) {
        throw new DpsError(DPS_ERROR.SIGNATURE_FAILED);
      }
      throw error;
    }
  }
}
