import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DpsError, dpsInputSchema } from '../src/modules/dps/domain/dps.types';
import { buildDpsXml } from '../src/modules/dps/domain/dps-xml';
import {
  RESTRICTED_102_LAYOUT_PROFILE,
  RESTRICTED_LAYOUT_PROFILE,
} from '../src/modules/dps/domain/layout';
import type { SigningMaterial } from '../src/modules/dps/domain/ports/dps-signer';
import { XmldsigDpsSigner } from '../src/modules/dps/infra/xmldsig-dps.signer';
import { XmllintSchemaValidator } from '../src/modules/dps/infra/xmllint-schema.validator';

const SYNTHETIC_SCHEMA = `<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:test" elementFormDefault="qualified">
  <xs:element name="value"><xs:simpleType><xs:restriction base="xs:string"><xs:pattern value="\\d{1,5}"/></xs:restriction></xs:simpleType></xs:element>
</xs:schema>`;

function commandAvailable(command: string, args: string[]): boolean {
  return spawnSync(command, args, { stdio: 'ignore' }).status === 0;
}

const describeWithOpenssl = commandAvailable('openssl', ['version'])
  ? describe
  : describe.skip;
const describeWithXmllint = commandAvailable('xmllint', ['--version'])
  ? describe
  : describe.skip;

function syntheticMaterial(): SigningMaterial {
  const directory = mkdtempSync(join(tmpdir(), 'nfse-signer-'));

  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=SYNTHETIC TEST:12345678000195',
        '-keyout',
        join(directory, 'key.pem'),
        '-out',
        join(directory, 'cert.pem'),
      ],
      { stdio: 'ignore' },
    );

    return {
      privateKeyPem: readFileSync(join(directory, 'key.pem'), 'utf8'),
      certificatePem: readFileSync(join(directory, 'cert.pem'), 'utf8'),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const input = dpsInputSchema.parse({
  environment: 'restricted',
  municipalityCode: '4205407',
  contributor: {
    cnpj: '12345678000195',
    simpleNationalOption: '1',
    specialRegime: '0',
  },
  series: '1',
  number: '2',
  issuedAt: '2026-12-05T12:30:00-03:00',
  competenceDate: '2026-12-05',
  service: {
    providedAtMunicipalityCode: '4205407',
    nationalTaxCode: '010101',
    description: 'Synthetic test service',
  },
  values: {
    serviceAmount: '100.00',
    issTaxation: '1',
    issWithheld: '1',
    totalTaxIndicator: '0',
  },
});

describeWithOpenssl('XmldsigDpsSigner', () => {
  const signer = new XmldsigDpsSigner();
  let material: SigningMaterial;

  beforeAll(() => {
    material = syntheticMaterial();
  });

  it('signs infDPS and places the signature after it', () => {
    const signed = signer.sign(
      buildDpsXml(input, RESTRICTED_LAYOUT_PROFILE),
      material,
    );

    expect(signed).toMatch(
      /<\/infDPS><Signature xmlns="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#">/,
    );
  });

  it('fails closed with a mismatched certificate', () => {
    const other = syntheticMaterial();

    expect(() =>
      signer.sign(buildDpsXml(input, RESTRICTED_LAYOUT_PROFILE), {
        privateKeyPem: material.privateKeyPem,
        certificatePem: other.certificatePem,
      }),
    ).toThrow(DpsError);
  });

  it.todo(
    'passes the pinned official XSD once the TSSerieDPS anchor issue is resolved (docs/PROTOCOL_CHECKLIST.md)',
  );
});

describeWithXmllint('XmllintSchemaValidator with xmllint installed', () => {
  const validator = new XmllintSchemaValidator();
  const directory = mkdtempSync(join(tmpdir(), 'nfse-schema-'));
  const schemaPath = join(directory, 'synthetic.xsd');
  writeFileSync(schemaPath, SYNTHETIC_SCHEMA);

  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  it('accepts a valid document', async () => {
    await expect(
      validator.validate('<value xmlns="urn:test">123</value>', schemaPath),
    ).resolves.toBeUndefined();
  });

  it('rejects an invalid document', async () => {
    await expect(
      validator.validate('<value xmlns="urn:test">abc</value>', schemaPath),
    ).rejects.toThrow('schema_invalid');
  });
});

describeWithXmllint('December 2026 official DPS v1.02 schema', () => {
  const validator = new XmllintSchemaValidator();
  const schemaPath = join(
    __dirname,
    '../../../schemas/nt004-restricted-20261208/DPS_v1.02.xsd',
  );

  it('validates the generated synthetic regular DPS', async () => {
    const xml = buildDpsXml(input, RESTRICTED_102_LAYOUT_PROFILE);
    await expect(validator.validate(xml, schemaPath)).resolves.toBeUndefined();
  });

  it('validates a taker CNPJ with letters', async () => {
    const xml = buildDpsXml(
      dpsInputSchema.parse({
        ...input,
        taker: { cnpj: '12ABC34501DE35', name: 'Synthetic taker' },
      }),
      RESTRICTED_102_LAYOUT_PROFILE,
    );

    expect(xml).toContain('<toma><CNPJ>12ABC34501DE35</CNPJ>');
    await expect(validator.validate(xml, schemaPath)).resolves.toBeUndefined();
  });
});

describe('XmllintSchemaValidator environment errors', () => {
  const validator = new XmllintSchemaValidator();
  const directory = mkdtempSync(join(tmpdir(), 'nfse-schema-'));
  const schemaPath = join(directory, 'synthetic.xsd');
  writeFileSync(schemaPath, SYNTHETIC_SCHEMA);
  const originalPath = process.env.PATH;

  afterEach(() => {
    process.env.PATH = originalPath;
  });

  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  it('reports a missing schema file', async () => {
    await expect(
      validator.validate(
        '<value xmlns="urn:test">1</value>',
        '/nonexistent.xsd',
      ),
    ).rejects.toThrow('schema_unavailable');
  });

  it('reports a missing xmllint executable', async () => {
    process.env.PATH = '';

    await expect(
      validator.validate('<value xmlns="urn:test">1</value>', schemaPath),
    ).rejects.toThrow('tool_unavailable');
  });
});
