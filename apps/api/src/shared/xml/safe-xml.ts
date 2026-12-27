import type { Document, Element, Node } from '@xmldom/xmldom';
import { DOMParser, ParseError, XMLSerializer } from '@xmldom/xmldom';

import { DomainError } from '../errors/domain-error';

export const NFSE_NAMESPACE = 'http://www.sped.fazenda.gov.br/nfse';
export const XMLDSIG_NAMESPACE = 'http://www.w3.org/2000/09/xmldsig#';

const FORBIDDEN_DECLARATIONS = /<!DOCTYPE|<!ENTITY/i;
const ELEMENT_NODE = 1;

export const XML_PARSE_ERROR = 'xml_invalid';

export class XmlParseError extends DomainError<typeof XML_PARSE_ERROR> {
  constructor() {
    super(XML_PARSE_ERROR);
  }
}

export function parseXml(xml: string, maxBytes: number): Document {
  const tooLarge = Buffer.byteLength(xml, 'utf8') > maxBytes;

  if (!xml || tooLarge || FORBIDDEN_DECLARATIONS.test(xml)) {
    throw new XmlParseError();
  }

  const parser = new DOMParser({
    onError: (level) => {
      if (level !== 'warning') throw new XmlParseError();
    },
  });

  try {
    return parser.parseFromString(xml, 'text/xml');
  } catch (error) {
    if (error instanceof ParseError || error instanceof XmlParseError) {
      throw new XmlParseError();
    }
    throw error;
  }
}

export function findElements(
  root: Document | Element,
  namespace: string,
  localName: string,
): Element[] {
  const list = root.getElementsByTagNameNS(namespace, localName);
  const elements: Element[] = [];

  for (let index = 0; index < list.length; index += 1) {
    const element = list.item(index);
    if (element) elements.push(element);
  }

  return elements;
}

export function isElement(node: Node | null): node is Element {
  return node !== null && node.nodeType === ELEMENT_NODE;
}

export function serializeXml(node: Node): string {
  return new XMLSerializer().serializeToString(node);
}
