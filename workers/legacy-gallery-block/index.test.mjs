import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './index.js';
import retired from './retired-media-paths.json' with { type: 'json' };

test('all 50 retired URLs return 410 with no-store headers', async () => {
  assert.equal(retired.pathCount, 50);
  assert.equal(retired.paths.length, 50);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('retired route reached origin'); };
  try {
    for (const pathname of retired.paths) {
      const response = await worker.fetch(new Request(`https://tbcourcompany.com${pathname}`));
      assert.equal(response.status, 410, pathname);
      assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    }
  } finally { globalThis.fetch = originalFetch; }
});

test('legacy gallery is still blocked and new paths pass through', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('upstream', {status: 200});
  try {
    for (const path of ['/galeria', '/galeria/obra']) {
      const response = await worker.fetch(new Request(`https://tbcourcompany.com${path}`));
      assert.equal(response.status, 410);
    }
    const response = await worker.fetch(new Request('https://tbcourcompany.com/media/objects/new-cover-example.webp'));
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'upstream');
  } finally { globalThis.fetch = originalFetch; }
});
