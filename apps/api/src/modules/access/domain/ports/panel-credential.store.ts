export const PANEL_CREDENTIAL_STORE = 'PANEL_CREDENTIAL_STORE';

export interface PanelCredentialStore {
  read(): Promise<string | null>;
  write(apiKey: string): Promise<void>;
}
