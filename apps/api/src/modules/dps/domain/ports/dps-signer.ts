import type { SigningMaterial } from '@shared/xml/xml-signature';

export type { SigningMaterial };

export const DPS_SIGNER = 'DPS_SIGNER';

export interface DpsSigner {
  sign(xml: string, material: SigningMaterial): string;
}
