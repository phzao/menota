import 'server-only';

const DEFAULT_API_URL = 'http://localhost:3001';
const DEFAULT_PANEL_DIRECTORY = '/var/lib/me-nota/panel';

export interface PanelServerConfig {
  apiUrl: string;
  panelDirectory: string;
}

export function panelServerConfig(): PanelServerConfig {
  return {
    apiUrl: process.env.ME_NOTA_API_URL ?? DEFAULT_API_URL,
    panelDirectory: process.env.ME_NOTA_PANEL_DIR ?? DEFAULT_PANEL_DIRECTORY,
  };
}
