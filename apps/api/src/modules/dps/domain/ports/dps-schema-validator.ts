export const DPS_SCHEMA_VALIDATOR = 'DPS_SCHEMA_VALIDATOR';

export interface DpsSchemaValidator {
  validate(xml: string, schemaPath: string): Promise<void>;
}
