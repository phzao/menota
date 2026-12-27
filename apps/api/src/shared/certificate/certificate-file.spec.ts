import { isCertificateFile, newCertificateFile } from './certificate-file';

describe('certificate files', () => {
  it('names every upload differently', () => {
    const name = newCertificateFile();

    expect(isCertificateFile(name)).toBe(true);
    expect(newCertificateFile()).not.toBe(name);
  });

  it('recognizes the legacy name and nothing else', () => {
    expect(isCertificateFile('certificate.pfx')).toBe(true);
    for (const name of ['secrets.json', '../certificate.pfx', 'other.pfx']) {
      expect(isCertificateFile(name)).toBe(false);
    }
  });
});
