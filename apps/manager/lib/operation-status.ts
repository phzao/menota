import type {
  EventView,
  ListedStatus,
  OperationSituation,
  OperationView,
  SubstitutionStatus,
} from './api-types';

export type Tone = 'ok' | 'bad' | 'warn' | 'muted' | 'info';

export const STATUS_LABELS: Record<
  ListedStatus,
  { label: string; tone: Tone }
> = {
  allocated: { label: 'Em preparo', tone: 'info' },
  signed: { label: 'Assinada, não enviada', tone: 'warn' },
  submitting: { label: 'Enviando', tone: 'info' },
  authorized: { label: 'Autorizada', tone: 'ok' },
  rejected: { label: 'Rejeitada', tone: 'bad' },
  uncertain: { label: 'Incerta', tone: 'warn' },
  needs_attention: { label: 'Atenção', tone: 'bad' },
  discarded: { label: 'Descartada', tone: 'muted' },
  cancelled: { label: 'Cancelada', tone: 'muted' },
};

const STATE_LABELS: Record<string, { label: string }> = STATUS_LABELS;

export function operationStateLabel(state: string): string {
  return STATE_LABELS[state]?.label.toLowerCase() ?? state;
}

export const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'authorized', label: 'Autorizadas' },
  { value: 'cancelled', label: 'Canceladas' },
  { value: 'rejected', label: 'Rejeitadas' },
  { value: 'uncertain', label: 'Incertas' },
  { value: 'needs_attention', label: 'Atenção' },
  { value: 'discarded', label: 'Descartadas' },
];

export const DISCARD_REASONS: Record<string, string> = {
  original_cancelled:
    'a nota original foi cancelada antes de a substituição ser enviada',
  certificate_changed:
    'o certificado foi trocado depois da assinatura e o operador escolheu descartar',
  allocation_discarded: 'o preparo foi interrompido e o operador descartou',
  signed_discarded: 'o envio foi interrompido e o operador descartou',
  cancellation_discarded:
    'o cancelamento foi interrompido e o operador descartou',
  replacement_superseded:
    'outra substituição da mesma nota foi confirmada como autorizada',
  original_replaced: 'uma substituição da nota foi confirmada como autorizada',
};

export const SUBSTITUTION_STATUS_TEXT: Record<
  SubstitutionStatus,
  { title: string; explanation: string }
> = {
  conflict: {
    title: 'Conflito entre notas',
    explanation:
      'Pode haver mais de uma nota válida, ou um cancelamento, para a mesma operação. Consulte as que ainda estão incertas. Se duas continuarem autorizadas, confira com o contador e cancele a que não deve valer.',
  },
  awaiting_confirmation: {
    title: 'Aguardando confirmação',
    explanation:
      'Uma substituição foi marcada como rejeitada manualmente. Abra essa nota e confirme na Sefin antes de substituir ou cancelar a original.',
  },
  replaced: {
    title: 'Nota substituída',
    explanation: 'Existe uma substituição autorizada para a nota original.',
  },
  in_progress: {
    title: 'Em andamento',
    explanation:
      'Há uma substituição ou um cancelamento sem resultado definitivo.',
  },
  free: {
    title: 'Sem pendência',
    explanation:
      'As substituições anteriores não tiveram efeito. A nota original pode ser substituída ou cancelada.',
  },
};

const ABANDONED_AFTER_MS = 10 * 60_000;

export const EVENT_STATE_LABELS: Record<string, string> = {
  pending: 'em preparo',
  signed: 'assinado, não enviado',
  submitting: 'enviando',
  accepted: 'aceito pela Sefin',
  uncertain: 'incerto',
  needs_attention: 'precisa de atenção',
  discarded: 'descartado',
};

export const CANCELLATION_REASONS = [
  { value: '1', label: 'Erro na emissão' },
  { value: '2', label: 'Serviço não prestado' },
  { value: '9', label: 'Outros' },
];

export type PendingAction =
  | 'reconcile'
  | 'resolve'
  | 'transmit'
  | 'discard'
  | 'reconcile_event'
  | 'transmit_event'
  | 'discard_event'
  | 'confirm_rejection'
  | 'correct_rejection';

export interface PendingCheck {
  consulted: number;
  warning: string | null;
}

export interface PendingIssue {
  title: string;
  explanation: string;
  actions: PendingAction[];
}

const IN_PROGRESS_ISSUE: PendingIssue = {
  title: 'Em andamento',
  explanation:
    'A operação ainda está sendo processada. Abra de novo em alguns minutos.',
  actions: [],
};

const ACTIVE_CANCELLATION = new Set([
  'pending',
  'signed',
  'submitting',
  'uncertain',
  'needs_attention',
]);

function certificateChanged(
  digest: string | null,
  current: string | null,
): boolean {
  return digest !== null && current !== null && digest !== current;
}

function isAbandoned(updatedAt: string, now: Date): boolean {
  return now.getTime() - Date.parse(updatedAt) >= ABANDONED_AFTER_MS;
}

function operationIssue(
  view: OperationView,
  currentDigest: string | null,
  now: Date,
): PendingIssue | null {
  switch (view.state) {
    case 'signed':
      return certificateChanged(view.signingCertificateDigest, currentDigest)
        ? {
            title: 'Assinada com o certificado anterior',
            explanation:
              'A DPS foi assinada com um certificado que não está mais configurado e não foi enviada. Transmita com o certificado atual (mesmo CPF/CNPJ) ou descarte; o número fica consumido.',
            actions: ['transmit', 'discard'],
          }
        : {
            title: 'Assinada e não enviada',
            explanation:
              'O envio foi interrompido antes de chegar à Sefin. Ela só é enviada se o mesmo pedido for repetido com a mesma chave de idempotência. Se não for mais usar, descarte; o número fica consumido.',
            actions: ['discard'],
          };
    case 'allocated':
      if (isAbandoned(view.updatedAt, now)) {
        return {
          title: 'Preparo interrompido',
          explanation:
            'O número foi reservado, mas a DPS não foi assinada nem enviada. Descarte se não for mais usar; o número fica consumido.',
          actions: ['discard'],
        };
      }
      return IN_PROGRESS_ISSUE;
    case 'submitting':
      return IN_PROGRESS_ISSUE;
    case 'uncertain':
      return {
        title: 'Resultado incerto',
        explanation:
          'Não sabemos se a Sefin recebeu a DPS. Consulte; nada é reenviado automaticamente. O painel também consulta sozinho, respeitando o intervalo de 5 minutos.',
        actions: ['reconcile'],
      };
    case 'needs_attention':
      return {
        title: 'Precisa de atenção',
        explanation:
          'As consultas não chegaram a uma conclusão. Consulte de novo ou resolva manualmente com a evidência obtida no portal da NFS-e.',
        actions: ['reconcile', 'resolve'],
      };
    default:
      return null;
  }
}

function cancellationIssue(
  event: EventView | null,
  state: string,
  currentDigest: string | null,
  now: Date,
): PendingIssue | null {
  if (!ACTIVE_CANCELLATION.has(state)) return null;
  if (
    state === 'signed' &&
    event &&
    certificateChanged(event.signingCertificateDigest, currentDigest)
  ) {
    return {
      title: 'Cancelamento assinado com o certificado anterior',
      explanation:
        'O pedido de cancelamento foi assinado com outro certificado e não foi enviado. Transmita com o certificado atual ou descarte e peça um novo cancelamento.',
      actions: ['transmit_event', 'discard_event'],
    };
  }
  if (state === 'uncertain' || state === 'needs_attention') {
    return {
      title:
        state === 'uncertain'
          ? 'Cancelamento incerto'
          : 'Cancelamento precisa de atenção',
      explanation:
        'Consulte a Sefin para saber se o cancelamento foi registrado.',
      actions: ['reconcile_event'],
    };
  }
  const unsent = state === 'pending' || state === 'signed';
  if (unsent && event && isAbandoned(event.updatedAt, now)) {
    return {
      title: 'Cancelamento interrompido',
      explanation:
        'O pedido não chegou a ser enviado à Sefin. Descarte para poder pedir outro cancelamento.',
      actions: ['discard_event'],
    };
  }
  return {
    title: 'Cancelamento em andamento',
    explanation: 'O pedido de cancelamento ainda está sendo processado.',
    actions: [],
  };
}

export function pendingIssues(
  view: OperationView,
  event: EventView | null,
  currentDigest: string | null,
  now: Date = new Date(),
): PendingIssue[] {
  return [
    operationIssue(view, currentDigest, now),
    view.cancellation
      ? cancellationIssue(event, view.cancellation.state, currentDigest, now)
      : null,
  ].filter((issue): issue is PendingIssue => issue !== null);
}

export function rejectionIssue(
  situation: OperationSituation,
): PendingIssue | null {
  switch (situation.manualRejection) {
    case 'unconfirmed':
      return {
        title: 'Rejeição registrada manualmente',
        explanation:
          'Confirme na Sefin que esta DPS não existe para liberar a nota original. Se ela tiver sido autorizada, corrija.',
        actions: ['confirm_rejection', 'correct_rejection'],
      };
    case 'confirmed':
      return {
        title: 'Rejeição confirmada',
        explanation:
          'A Sefin informou que não encontrou esta DPS. Se uma autorização aparecer depois, corrija.',
        actions: ['correct_rejection'],
      };
    default:
      return null;
  }
}

export function canCancel(view: OperationView): boolean {
  return view.state === 'authorized' && view.cancellation === null;
}
