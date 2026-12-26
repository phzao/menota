import { SignedXml } from 'xml-crypto';

import { DomainError } from '../errors/domain-error';
import { isNativeError } from '../errors/native-error';

import {
  findElements,
  parseXml,
  serializeXml,
  XMLDSIG_NAMESPACE,
  XmlParseError,
} from './safe-xml';

export const XMLDSIG_ALGORITHM = {
  SIGNATURE: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1',
  DIGEST: 'http://www.w3.org/2000/09/xmldsig#sha1',
  CANONICALIZATION: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
} as const;

const SIGNATURE_ELEMENT = 'Signature';
const SINGLE_REFERENCE = 1;

export interface SigningMaterial {
  privateKeyPem: string;
  certificatePem: string;
}

export interface SignatureVerification {
  xml: string;
  signedElement: string;
  certificatePem: string;
  maxBytes: number;
}

export const XML_SIGNATURE_ERROR = 'signature_failed';

export class XmlSignatureError extends DomainError<typeof XML_SIGNATURE_ERROR> {
  constructor() {
    super(XML_SIGNATURE_ERROR);
  }
}

function elementXpath(localName: string): string {
  return `//*[local-name(.)='${localName}']`;
}

export function signAfterElement(input: {
  xml: string;
  signedElement: string;
  material: SigningMaterial;
}): string {
  const xpath = elementXpath(input.signedElement);
  const signer = new SignedXml({
    privateKey: input.material.privateKeyPem,
    publicCert: input.material.certificatePem,
    signatureAlgorithm: XMLDSIG_ALGORITHM.SIGNATURE,
    canonicalizationAlgorithm: XMLDSIG_ALGORITHM.CANONICALIZATION,
  });

  signer.addReference({
    xpath,
    transforms: [XMLDSIG_ALGORITHM.CANONICALIZATION],
    digestAlgorithm: XMLDSIG_ALGORITHM.DIGEST,
  });

  try {
    signer.computeSignature(input.xml, {
      location: { reference: xpath, action: 'after' },
    });
  } catch (error) {
    if (isNativeError(error)) throw new XmlSignatureError();
    throw error;
  }

  return signer.getSignedXml();
}

export function verifySignedElement(input: SignatureVerification): void {
  const signature = singleSignature(input.xml, input.maxBytes);
  const verifier = new SignedXml({
    publicCert: input.certificatePem,
    getCertFromKeyInfo: () => null,
  });

  let valid: boolean;

  try {
    verifier.loadSignature(signature);
    valid = verifier.checkSignature(input.xml);
  } catch (error) {
    if (isNativeError(error)) throw new XmlSignatureError();
    throw error;
  }

  const references = verifier.getSignedReferences();
  const signsOnlyTarget =
    references.length === SINGLE_REFERENCE &&
    references[0].includes(input.signedElement);

  if (!valid || !signsOnlyTarget) throw new XmlSignatureError();
}

function singleSignature(xml: string, maxBytes: number): string {
  try {
    const document = parseXml(xml, maxBytes);
    const signatures = findElements(
      document,
      XMLDSIG_NAMESPACE,
      SIGNATURE_ELEMENT,
    );

    if (signatures.length !== SINGLE_REFERENCE) throw new XmlSignatureError();

    return serializeXml(signatures[0]);
  } catch (error) {
    if (error instanceof XmlParseError) throw new XmlSignatureError();
    throw error;
  }
}
