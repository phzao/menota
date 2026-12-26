export const WIZARD_STEPS = [
  'empresa',
  'certificado',
  'modelo',
  'pronto',
] as const;

export type WizardStep = (typeof WIZARD_STEPS)[number];

export interface WizardFacts {
  hasIssuer: boolean;
  hasCertificate: boolean;
  activeTemplates: number;
}

export function pendingStep(facts: WizardFacts): WizardStep {
  if (!facts.hasIssuer) return 'empresa';
  if (!facts.hasCertificate) return 'certificado';
  if (facts.activeTemplates === 0) return 'modelo';
  return 'pronto';
}

export function isSetupComplete(facts: WizardFacts): boolean {
  return pendingStep(facts) === 'pronto';
}

export function reachableStep(
  requested: string | undefined,
  facts: WizardFacts,
): WizardStep {
  const pending = pendingStep(facts);
  const index = WIZARD_STEPS.findIndex((step) => step === requested);
  if (index === -1) return pending;
  return index <= WIZARD_STEPS.indexOf(pending) ? WIZARD_STEPS[index] : pending;
}
