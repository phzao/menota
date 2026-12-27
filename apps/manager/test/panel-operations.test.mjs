import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  documentLabel,
  isValidCnpj,
  isValidCpf,
  takerDocument,
} from '../lib/document.ts';
import {
  brasiliaDate,
  brasiliaTimestamp,
  issuanceRequest,
  issueFormErrors,
  issueReview,
  parseAmount,
  reviewProblem,
} from '../lib/issuance-form.ts';
import {
  issueIdempotencyKey,
  issuePath,
  issueRequestId,
} from '../lib/issue-request.ts';
import { listFilter, listHref } from '../lib/list-filter.ts';
import { pendingTransmissionsMessage } from '../lib/messages.ts';
import {
  canCancel,
  pendingIssues,
  rejectionIssue,
} from '../lib/operation-status.ts';

const NOW = new Date('2026-12-25T13:05:09.123Z');

const baseView = {
  id: 'op-1',
  state: 'authorized',
  dpsId: 'DPS1',
  layout: 'nt009',
  replacesOperationId: null,
  accessKey: null,
  category: null,
  governmentCode: null,
  reconciliationCount: 0,
  discardReason: null,
  environment: 'restricted',
  nfseNumber: '1',
  signingCertificateDigest: 'a',
  summary: {
    takerDocument: null,
    takerName: null,
    serviceAmount: null,
    issuedAt: null,
    serviceDescription: null,
  },
  cancellation: null,
  updatedAt: NOW.toISOString(),
};

test('CPF and CNPJ check digits are verified', () => {
  assert.equal(isValidCpf('11144477735'), true);
  assert.equal(isValidCpf('11144477700'), false);
  assert.equal(isValidCpf('11111111111'), false);
  assert.equal(isValidCnpj('11222333000181'), true);
  assert.equal(isValidCnpj('11222333000100'), false);
  assert.deepEqual(takerDocument('11144477735'), { cpf: '11144477735' });
  assert.deepEqual(takerDocument('11222333000181'), { cnpj: '11222333000181' });
  assert.equal(takerDocument('123'), null);
});

test('times follow Brasília', () => {
  assert.equal(brasiliaTimestamp(NOW), '2026-12-25T10:05:09-03:00');
  assert.equal(brasiliaDate(new Date('2026-12-26T01:00:00Z')), '2026-12-25');
});

test('amounts accept the Brazilian format', () => {
  assert.equal(parseAmount('1.500,00'), '1500.00');
  assert.equal(parseAmount('R$ 99'), '99.00');
  assert.equal(parseAmount('1500.5'), '1500.50');
  assert.equal(parseAmount('0'), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('1.234.567,8'), '1234567.80');
  assert.equal(parseAmount('1.500'), '1500.00');
  assert.equal(parseAmount('R$ 0,50'), '0.50');
  for (const malformed of [
    '1.5,00',
    '1..2,34',
    '12 34',
    '1,2,3',
    '1.500.5',
    '1,234',
    '-5',
    '1e3',
    '12345678901234',
  ]) {
    assert.equal(parseAmount(malformed), null, malformed);
  }
});

const values = {
  templateId: 'tpl',
  description: '',
  amount: '1.500,00',
  competenceDate: '2026-12-01',
  takerDocument: '111.444.777-35',
  takerName: ' Maria ',
};

test('the issue form reports each invalid field', () => {
  assert.deepEqual(issueFormErrors(values, NOW), {});
  const errors = issueFormErrors(
    {
      ...values,
      templateId: '',
      amount: '0',
      competenceDate: '2027-01-01',
      takerDocument: '1',
      takerName: '',
    },
    NOW,
  );
  assert.deepEqual(Object.keys(errors).sort(), [
    'amount',
    'competenceDate',
    'takerDocument',
    'takerName',
    'templateId',
  ]);
});

test('a CNPJ with letters is kept as typed', () => {
  const context = {
    contributorId: 'c',
    environment: 'restricted',
    series: '1',
    issuedAt: '2026-12-25T10:05:09-03:00',
  };
  for (const takerDocument of ['98.T44.772/5D7Z-58', '98t447725d7z58']) {
    const typed = { ...values, takerDocument };
    assert.deepEqual(issueFormErrors(typed, NOW), {});
    assert.deepEqual(issuanceRequest(typed, context).taker, {
      cnpj: '98T447725D7Z58',
      name: 'Maria',
    });
  }
  assert.equal(isValidCnpj('12ABC34501DE35'), true);
  assert.equal(isValidCnpj('12ABC34501DE36'), false);
  assert.equal(documentLabel('98T447725D7Z58'), 'CNPJ');
  assert.equal(documentLabel('11144477735'), 'CPF');

  for (const digits of ['11144477735', '11222333000181']) {
    for (let position = 0; position <= digits.length; position += 1) {
      for (const extra of ['A', 'z', 'TDZ', '#', '_']) {
        const document =
          digits.slice(0, position) + extra + digits.slice(position);
        const altered = { ...values, takerDocument: document };
        const { taker } = issuanceRequest(altered, context);
        assert.equal(taker.cpf, undefined, document);
        assert.ok(
          taker.cnpj === undefined || taker.cnpj === document.toUpperCase(),
          document,
        );
      }
    }
  }
});

test('the competence date must exist and not be ahead of Brasília', () => {
  const at = (competenceDate, now = NOW) =>
    issueFormErrors({ ...values, competenceDate }, now).competenceDate;

  assert.ok(at('2026-02-31'));
  assert.ok(at('2026-02-29'));
  assert.ok(at(''));
  assert.equal(at('2024-02-29'), undefined);

  const lateEvening = new Date('2026-12-26T02:59:59Z');
  assert.equal(at('2026-12-25', lateEvening), undefined);
  assert.ok(at('2026-12-26', lateEvening));
  assert.equal(listFilter({ de: '2026-02-31' }).from, '');
});

test('the usual document punctuation is accepted', () => {
  for (const takerDocument of [
    '11144477735',
    '111.444.777-35',
    ' 111 444 777 35 ',
    '11222333000181',
    '11.222.333/0001-81',
  ]) {
    assert.deepEqual(issueFormErrors({ ...values, takerDocument }, NOW), {});
  }
});

test('the issue request uses the template and only what changes', () => {
  const request = issuanceRequest(values, {
    contributorId: 'contributor',
    environment: 'restricted',
    series: '1',
    issuedAt: '2026-12-25T10:05:09-03:00',
  });
  assert.deepEqual(request, {
    contributorId: 'contributor',
    environment: 'restricted',
    series: '1',
    issuedAt: '2026-12-25T10:05:09-03:00',
    competenceDate: '2026-12-01',
    serviceTemplateId: 'tpl',
    taker: { cpf: '11144477735', name: 'Maria' },
    values: { serviceAmount: '1500.00' },
  });
  const described = issuanceRequest(
    { ...values, description: 'Dezembro' },
    {
      contributorId: 'c',
      environment: 'production',
      series: '1',
      issuedAt: '2026-12-25T10:05:09-03:00',
    },
  );
  assert.deepEqual(described.service, { description: 'Dezembro' });
  const pinned = issuanceRequest(values, {
    contributorId: 'c',
    environment: 'restricted',
    series: '1',
    issuedAt: '2026-12-25T10:05:09-03:00',
    templateUpdatedAt: '2026-12-20T12:00:00.000Z',
  });
  assert.equal(pinned.serviceTemplateUpdatedAt, '2026-12-20T12:00:00.000Z');
});

test('the issue URL carries only a random identifier', () => {
  const id = '550e8400-e29b-41d4-a716-446655440000';
  assert.equal(issueRequestId(id), id);
  assert.equal(issuePath(id), `/emitir?requestId=${id}`);
  assert.equal(issueIdempotencyKey(id), `panel-${id}`);
  for (const value of [undefined, '', '11222333000181', `${id}x`, [id]]) {
    assert.equal(issueRequestId(value), null);
  }
});

test('leaving production reports the transmissions still authorized', () => {
  assert.match(pendingTransmissionsMessage('1'), /Existe 1 transmissão /);
  assert.match(pendingTransmissionsMessage('3'), /Existem 3 transmissões /);
  for (const value of ['0', '-1', '<b>', undefined, ['2']]) {
    assert.equal(pendingTransmissionsMessage(value), null);
  }
});

test('pending issues offer only the actions that apply', () => {
  const changed = pendingIssues(
    { ...baseView, state: 'signed', signingCertificateDigest: 'old' },
    null,
    'new',
  );
  assert.deepEqual(changed[0].actions, ['transmit', 'discard']);
  const interrupted = pendingIssues(
    { ...baseView, state: 'signed', signingCertificateDigest: 'same' },
    null,
    'same',
  );
  assert.deepEqual(interrupted[0].actions, ['discard']);
  assert.deepEqual(
    pendingIssues({ ...baseView, state: 'uncertain' }, null, 'a')[0].actions,
    ['reconcile'],
  );
  assert.deepEqual(
    pendingIssues({ ...baseView, state: 'needs_attention' }, null, 'a')[0]
      .actions,
    ['reconcile', 'resolve'],
  );
  const cancellation = pendingIssues(
    { ...baseView, cancellation: { eventId: 'ev', state: 'uncertain' } },
    null,
    'a',
  );
  assert.deepEqual(cancellation[0].actions, ['reconcile_event']);
  assert.deepEqual(pendingIssues(baseView, null, 'a'), []);
});

test('work in preparation can be discarded only after it stops changing', () => {
  const allocated = { ...baseView, state: 'allocated' };
  const cancelling = {
    ...baseView,
    cancellation: { eventId: 'ev', state: 'pending' },
  };
  const event = { state: 'pending', updatedAt: NOW.toISOString() };
  const soon = new Date(NOW.getTime() + 9 * 60_000);
  const later = new Date(NOW.getTime() + 10 * 60_000);

  assert.deepEqual(pendingIssues(allocated, null, 'a', soon)[0].actions, []);
  assert.deepEqual(pendingIssues(allocated, null, 'a', later)[0].actions, [
    'discard',
  ]);
  assert.deepEqual(pendingIssues(cancelling, event, 'a', soon)[0].actions, []);
  assert.deepEqual(pendingIssues(cancelling, event, 'a', later)[0].actions, [
    'discard_event',
  ]);
});

test('a manual rejection can be confirmed once and corrected afterwards', () => {
  const actions = (manualRejection) =>
    rejectionIssue({ manualRejection, substitutionGroups: [] })?.actions ?? [];

  assert.deepEqual(actions('unconfirmed'), [
    'confirm_rejection',
    'correct_rejection',
  ]);
  assert.deepEqual(actions('confirmed'), ['correct_rejection']);
  assert.deepEqual(actions(null), []);
});

test('only an authorized note without a cancellation can be cancelled', () => {
  assert.equal(canCancel(baseView), true);
  assert.equal(
    canCancel({
      ...baseView,
      cancellation: { eventId: 'ev', state: 'accepted' },
    }),
    false,
  );
  assert.equal(canCancel({ ...baseView, state: 'uncertain' }), false);
});

test('list filters come from the query string and round-trip', () => {
  const filter = listFilter({
    de: '2026-12-01',
    ate: 'x',
    tomador: '111.444.777-35',
    situacao: 'cancelled',
    pagina: '2',
  });
  assert.deepEqual(filter, {
    from: '2026-12-01',
    to: '',
    taker: '11144477735',
    state: 'cancelled',
    page: 2,
  });
  assert.equal(
    listHref('/notas', filter, 3),
    '/notas?de=2026-12-01&tomador=11144477735&situacao=cancelled&pagina=3',
  );
  assert.equal(listFilter({ situacao: 'unknown', pagina: '-1' }).page, 1);
});

test('confirming needs the environment, series and time seen at review, issued a minute behind the Sefin clock', () => {
  const review = issueReview('restricted', '1', NOW);
  const current = { environment: 'restricted', series: '1' };
  const soon = new Date(NOW.getTime() + 60_000);
  const late = new Date(NOW.getTime() + 31 * 60_000);

  assert.equal(review.issuedAt, '2026-12-25T10:04:09-03:00');
  assert.equal(
    issueReview('restricted', '1', NOW, 5).issuedAt,
    '2026-12-25T10:04:04-03:00',
  );
  assert.equal(
    issueReview('restricted', '1', NOW, -10).issuedAt,
    '2026-12-25T10:04:19-03:00',
  );
  assert.equal(reviewProblem(review, current, soon), null);
  assert.equal(
    reviewProblem(review, { ...current, environment: 'production' }, soon),
    'environment_changed',
  );
  assert.equal(
    reviewProblem(review, { ...current, series: '2' }, soon),
    'series_changed',
  );
  assert.equal(reviewProblem(review, current, late), 'review_expired');
  assert.equal(
    reviewProblem({ ...review, issuedAt: 'forged' }, current, soon),
    'review_expired',
  );
});
