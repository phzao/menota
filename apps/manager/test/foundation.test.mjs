import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const packageJson = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);

test('Manager remains a standalone workspace application', () => {
  assert.equal(packageJson.name, '@nfse/manager');
  assert.ok(packageJson.dependencies.next);
});
