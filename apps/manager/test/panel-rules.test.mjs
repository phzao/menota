import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fieldErrors } from '../lib/form-errors.ts';
import {
  formatDocument,
  normalizePercentage,
  onlyDocumentCharacters,
} from '../lib/format.ts';
import {
  certificateCheckStates,
  errorMessage,
  sefinMessage,
} from '../lib/messages.ts';
import {
  DEFAULT_PANEL_HOSTS,
  guardRequest,
  parseAllowedHosts,
} from '../lib/request-guard.ts';
import { pendingStep, reachableStep } from '../lib/wizard.ts';

const hosts = DEFAULT_PANEL_HOSTS;

test('the panel accepts same-origin requests on its own host', () => {
  assert.deepEqual(
    guardRequest(
      { method: 'GET', host: 'localhost:3000', origin: null },
      hosts,
    ),
    { allowed: true },
  );
  assert.deepEqual(
    guardRequest(
      {
        method: 'POST',
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
      },
      hosts,
    ),
    { allowed: true },
  );
});

test('the panel refuses other hosts (DNS rebinding)', () => {
  assert.deepEqual(
    guardRequest(
      { method: 'GET', host: 'evil.example:3000', origin: null },
      hosts,
    ),
    { allowed: false, reason: 'unknown_host' },
  );
  assert.deepEqual(
    guardRequest({ method: 'GET', host: null, origin: null }, hosts),
    { allowed: false, reason: 'unknown_host' },
  );
});

test('the panel refuses writes without a matching origin (CSRF)', () => {
  for (const origin of [
    null,
    'http://evil.example',
    'http://localhost:3001',
    'not a url',
  ]) {
    assert.deepEqual(
      guardRequest({ method: 'POST', host: 'localhost:3000', origin }, hosts),
      { allowed: false, reason: 'cross_origin' },
    );
  }
});

test('allowed hosts come from the variable, with a safe default', () => {
  assert.deepEqual(parseAllowedHosts(undefined), DEFAULT_PANEL_HOSTS);
  assert.deepEqual(parseAllowedHosts(' Panel.Local:8080 , '), [
    'panel.local:8080',
  ]);
});

test('the wizard goes to the first missing step and never skips ahead', () => {
  const empty = { hasIssuer: false, hasCertificate: false, activeTemplates: 0 };
  const done = { hasIssuer: true, hasCertificate: true, activeTemplates: 1 };
  assert.equal(pendingStep(empty), 'empresa');
  assert.equal(pendingStep({ ...empty, hasIssuer: true }), 'certificado');
  assert.equal(pendingStep({ ...done, activeTemplates: 0 }), 'modelo');
  assert.equal(pendingStep(done), 'pronto');
  assert.equal(reachableStep('modelo', empty), 'empresa');
  assert.equal(reachableStep('empresa', done), 'empresa');
  assert.equal(reachableStep('unknown', done), 'pronto');
});

test('certificate checks show passed, failed and not checked items', () => {
  const states = certificateCheckStates('certificate_expired').map(
    (check) => check.state,
  );
  assert.deepEqual(states, [
    'passed',
    'passed',
    'failed',
    'not_checked',
    'not_checked',
    'not_checked',
  ]);
  assert.ok(
    certificateCheckStates(null).every((check) => check.state === 'passed'),
  );
  assert.ok(
    certificateCheckStates('trust_store_invalid').every(
      (check) => check.state === 'not_checked',
    ),
  );
});

test('messages are in Portuguese, with the original text as fallback', () => {
  assert.match(errorMessage('api_unreachable'), /API/);
  assert.equal(errorMessage('something_new'), 'Erro da API: something_new.');
  assert.match(sefinMessage('E0712', null), /Simples/);
  assert.equal(sefinMessage('E9999', 'Texto da Sefin'), 'Texto da Sefin');
});

test('documents and percentages are normalized for the API', () => {
  assert.equal(onlyDocumentCharacters('12.345.678/0001-95'), '12345678000195');
  assert.equal(formatDocument('12345678000195'), '12.345.678/0001-95');
  assert.equal(formatDocument('12345678909'), '123.456.789-09');
  assert.equal(normalizePercentage('6'), '6.00');
  assert.equal(normalizePercentage('6,5'), '6.50');
  assert.equal(normalizePercentage('abc'), 'abc');
});

test('API validation details become Portuguese field errors', () => {
  const errors = fieldErrors([
    {
      path: 'issuer',
      code: 'custom',
      message: 'Invalid issuer municipality code',
    },
    {
      path: 'nationalTaxCode',
      code: 'invalid_format',
      message: 'Invalid string',
    },
    {
      path: 'totalTaxIndicator',
      code: 'custom',
      message:
        'totalTaxIndicator is not allowed for ME/EPP Simples Nacional contributors; use totalTaxPercentage',
    },
  ]);
  assert.match(errors.municipalityCode, /IBGE/);
  assert.equal(errors.nationalTaxCode, 'Valor inválido.');
  assert.match(errors.taxTotal, /percentual/);
});
