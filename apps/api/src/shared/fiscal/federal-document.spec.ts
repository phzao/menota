import { paddedInscription, parseFederalDocument } from './federal-document';

describe('federal document', () => {
  it('parses a valid CPF and pads the DPS inscription', () => {
    const document = parseFederalDocument('52998224725');
    expect(document).toEqual({ type: 'cpf', value: '52998224725' });
    expect(paddedInscription(document)).toBe('00052998224725');
  });

  it('rejects an incorrect CPF check digit', () => {
    expect(() => parseFederalDocument('52998224726')).toThrow();
    expect(() => parseFederalDocument('11111111111')).toThrow();
  });

  it('handles numeric and alphanumeric CNPJ', () => {
    expect(parseFederalDocument('12345678000195')).toEqual({
      type: 'cnpj',
      value: '12345678000195',
    });
    expect(parseFederalDocument('12abc34501de35')).toEqual({
      type: 'cnpj',
      value: '12ABC34501DE35',
    });
    expect(() => parseFederalDocument('12ABC34501DE36')).toThrow();
  });
});
