import assert from 'node:assert/strict';
import { test } from 'node:test';

import nextConfig from '../next.config.mjs';

test('native forms keep their origin and other sites get no referrer', async () => {
  const [{ source, headers }] = await nextConfig.headers();
  const policy = headers.find(({ key }) => key === 'Referrer-Policy');

  assert.equal(source, '/:path*');
  assert.equal(policy?.value, 'same-origin');
});
