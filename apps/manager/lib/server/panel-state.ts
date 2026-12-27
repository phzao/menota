import 'server-only';

import { cache } from 'react';

import type { LocalStatus, ServiceTemplate } from '../api-types';
import type { WizardFacts } from '../wizard';

import { localStatus, serviceTemplates } from './local-api';

export type PanelState =
  | {
      ok: true;
      status: LocalStatus;
      templates: ServiceTemplate[];
      facts: WizardFacts;
    }
  | { ok: false; error: string };

const LOCAL_MODE = 'local';
const ISSUER_NOT_CONFIGURED = 'issuer_not_configured';

export const loadPanelState = cache(async (): Promise<PanelState> => {
  const status = await localStatus();
  if (!status.ok) return { ok: false, error: status.error };

  const local = status.data.settings.mode === LOCAL_MODE;
  const hasIssuer = status.data.settings.issuer !== null;
  const templates = local && hasIssuer ? await serviceTemplates() : null;
  if (templates && !templates.ok && templates.error !== ISSUER_NOT_CONFIGURED) {
    return { ok: false, error: templates.error };
  }

  const active = templates?.ok ? templates.data : [];
  return {
    ok: true,
    status: status.data,
    templates: active,
    facts: {
      hasIssuer,
      hasCertificate: status.data.settings.certificate !== null,
      activeTemplates: active.length,
    },
  };
});
