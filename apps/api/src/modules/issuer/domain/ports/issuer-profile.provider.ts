import type { IssuerProfile } from '../issuer.types';

export const ISSUER_PROFILE_PROVIDER = 'ISSUER_PROFILE_PROVIDER';
export interface IssuerProfileProvider {
  resolve(contributorId: string): Promise<IssuerProfile>;
}
