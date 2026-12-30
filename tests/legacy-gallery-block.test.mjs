import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/galeria/[[path]].js';

test('legacy gallery route is permanently gone and never cacheable', async () => {
  const response = onRequest();
  assert.equal(response.status, 410);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(await response.text(), '');
});
