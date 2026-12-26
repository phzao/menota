import { dpsInputSchema } from './dps.types';
import { buildDpsXml } from './dps-xml';
import {
  LEGACY_LAYOUT_PROFILE,
  RESTRICTED_102_LAYOUT_PROFILE,
  RESTRICTED_LAYOUT_PROFILE,
} from './layout';

describe('buildDpsXml', () => {
  it('builds an escaped XML document without sending it', () => {
    const input = dpsInputSchema.parse({
      environment: 'production',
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
        description: 'Testing & development',
      },
      values: {
        serviceAmount: '100.00',
        issTaxation: '1',
        issWithheld: '1',
        totalTaxIndicator: '0',
      },
    });
    const xml = buildDpsXml(input, RESTRICTED_LAYOUT_PROFILE);
    expect(xml).toContain('versao="1.01"');
    expect(xml).toContain('Testing &amp; development');
    expect(xml).toContain('<tpAmb>1</tpAmb>');
    expect(xml).toContain('<tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>');
    expect(xml).toContain('</prest><indDest>0</indDest><serv>');
    expect(xml).toContain('<totTrib><indTotTrib>0</indTotTrib></totTrib>');
  });
  it('builds the December restricted DPS v1.02 document', () => {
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
        description: 'Synthetic test',
        nbs: '115062100',
      },
      values: {
        serviceAmount: '100.00',
        issTaxation: '1',
        issWithheld: '1',
        totalTaxIndicator: '0',
      },
    });
    const xml = buildDpsXml(input, RESTRICTED_102_LAYOUT_PROFILE);
    expect(xml).toContain('versao="1.02"');
    expect(xml).toContain('<tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>');
    expect(xml).toContain('</prest><indDest>0</indDest><serv>');
    expect(xml).toContain(
      '<cTribNac>010101</cTribNac><cNBS>115062100</cNBS><xDescServ>Synthetic test</xDescServ>',
    );
  });

  it('keeps the legacy DPS layout free of November-only fields', () => {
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
        description: 'Synthetic test',
        nbs: '115062100',
      },
      values: {
        serviceAmount: '100.00',
        issTaxation: '1',
        issWithheld: '1',
        totalTaxIndicator: '0',
      },
    });
    const xml = buildDpsXml(input, LEGACY_LAYOUT_PROFILE);
    expect(xml).not.toContain('<finNFSe>');
    expect(xml).not.toContain('<indDest>');
    expect(xml).toContain('<tpEmit>1</tpEmit><cLocEmi>');
    expect(xml).toContain(
      '<xDescServ>Synthetic test</xDescServ><cNBS>115062100</cNBS>',
    );
  });

  it('includes the third official ISSQN withholding option and Simples Nacional percentage', () => {
    const input = dpsInputSchema.parse({
      environment: 'production',
      municipalityCode: '4205407',
      contributor: {
        cnpj: '12345678000195',
        simpleNationalOption: '3',
        specialRegime: '0',
        simpleNationalTaxRegime: '1',
      },
      series: '1',
      number: '3',
      issuedAt: '2026-12-05T12:30:00-03:00',
      competenceDate: '2026-12-05',
      service: {
        providedAtMunicipalityCode: '4205407',
        nationalTaxCode: '010101',
        description: 'Software services',
      },
      values: {
        serviceAmount: '100.00',
        issTaxation: '1',
        issWithheld: '3',
        totalTaxPercentage: '6.00',
      },
    });
    const xml = buildDpsXml(input, RESTRICTED_LAYOUT_PROFILE);
    expect(xml).toContain('<tpRetISSQN>3</tpRetISSQN>');
    expect(xml).toContain('<totTrib><pTotTribSN>6.00</pTotTribSN></totTrib>');
  });

  it('rejects an omitted tax-total choice or an alphanumeric CNPJ on the NT 004 schema', () => {
    const values = {
      environment: 'production',
      municipalityCode: '4205407',
      contributor: {
        cnpj: '12ABC345000190',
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
        description: 'Software services',
      },
      values: { serviceAmount: '100.00', issTaxation: '1', issWithheld: '1' },
    };
    expect(dpsInputSchema.safeParse(values).success).toBe(false);
    expect(
      dpsInputSchema.safeParse({
        ...values,
        contributor: { ...values.contributor, cnpj: '12345678000195' },
      }).success,
    ).toBe(false);
  });

  it('builds the NT 004 substitution group before the provider', () => {
    const input = dpsInputSchema.parse({
      environment: 'restricted',
      municipalityCode: '4205407',
      contributor: {
        cnpj: '12345678000195',
        simpleNationalOption: '1',
        specialRegime: '0',
      },
      series: '1',
      number: '4',
      issuedAt: '2026-12-07T12:30:00-03:00',
      competenceDate: '2026-12-07',
      substitution: {
        accessKey: '1'.repeat(50),
        reasonCode: '99',
        reason: 'Correction of service details',
      },
      service: {
        providedAtMunicipalityCode: '4205407',
        nationalTaxCode: '010101',
        description: 'Corrected service',
      },
      values: {
        serviceAmount: '100.00',
        issTaxation: '1',
        issWithheld: '1',
        totalTaxIndicator: '0',
      },
    });

    const xml = buildDpsXml(input, RESTRICTED_LAYOUT_PROFILE);
    expect(xml).toContain(
      `<subst><chSubstda>${'1'.repeat(50)}</chSubstda><cMotivo>99</cMotivo><xMotivo>Correction of service details</xMotivo></subst>`,
    );
    expect(xml.indexOf('<subst>')).toBeLessThan(xml.indexOf('<prest>'));
  });

  it('rejects invalid substitution access keys and short explanations', () => {
    const input = {
      environment: 'restricted',
      municipalityCode: '4205407',
      contributor: {
        cnpj: '12345678000195',
        simpleNationalOption: '1',
        specialRegime: '0',
      },
      series: '1',
      number: '4',
      issuedAt: '2026-12-07T12:30:00-03:00',
      competenceDate: '2026-12-07',
      service: {
        providedAtMunicipalityCode: '4205407',
        nationalTaxCode: '010101',
        description: 'Corrected service',
      },
      values: {
        serviceAmount: '100.00',
        issTaxation: '1',
        issWithheld: '1',
        totalTaxIndicator: '0',
      },
    };

    expect(
      dpsInputSchema.safeParse({
        ...input,
        substitution: { accessKey: 'INVALID', reasonCode: '99' },
      }).success,
    ).toBe(false);

    expect(
      dpsInputSchema.safeParse({
        ...input,
        substitution: {
          accessKey: '1'.repeat(50),
          reasonCode: '99',
          reason: 'short',
        },
      }).success,
    ).toBe(false);
  });
});
