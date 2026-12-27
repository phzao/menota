import {
  findElements,
  NFSE_NAMESPACE,
  parseXml,
  XmlParseError,
} from './safe-xml';

const LIMIT = 4096;

describe('parseXml', () => {
  it('parses well-formed XML', () => {
    const document = parseXml(
      `<NFSe xmlns="${NFSE_NAMESPACE}"><infNFSe Id="NFS1"/></NFSe>`,
      LIMIT,
    );

    expect(findElements(document, NFSE_NAMESPACE, 'infNFSe')).toHaveLength(1);
  });

  it('rejects DTD and entity declarations', () => {
    expect(() =>
      parseXml('<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>', LIMIT),
    ).toThrow(XmlParseError);
  });

  it('rejects malformed XML', () => {
    expect(() => parseXml('<a><b></a>', LIMIT)).toThrow(XmlParseError);
  });

  it('rejects documents above the size limit', () => {
    expect(() => parseXml(`<a>${'x'.repeat(LIMIT)}</a>`, LIMIT)).toThrow(
      XmlParseError,
    );
  });

  it('rejects empty input', () => {
    expect(() => parseXml('', LIMIT)).toThrow(XmlParseError);
  });
});
