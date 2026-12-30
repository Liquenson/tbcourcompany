import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/galeria/[[path]].js';
import worker from '../workers/legacy-gallery-block/index.js';

test('legacy gallery route is permanently gone and never cacheable', async () => {
  const response = onRequest();
  assert.equal(response.status, 410);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(await response.text(), '');
});

test('edge worker blocks legacy gallery paths with a non-cacheable 410', async () => {
  for (const path of ['/galeria', '/galeria/', '/galeria/private.mp4']) {
    const response = await worker.fetch(new Request(`https://tbcourcompany.com${path}`));
    assert.equal(response.status, 410, path);
    assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, noarchive');
    assert.equal(await response.text(), 'Gone');
  }
});
