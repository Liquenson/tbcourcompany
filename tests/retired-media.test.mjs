import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/media/objects/[[path]].js';
import retired from '../workers/legacy-gallery-block/retired-media-paths.json' with { type: 'json' };

test('Pages devuelve 410 para las 50 URL retiradas y no-cache', async () => {
  assert.equal(retired.pathCount, 50);
  assert.equal(retired.paths.length, 50);
  for (const pathname of retired.paths) {
    let nextCalled = false;
    const response = await onRequest({
      request: new Request(`https://tbcourcompany.com${pathname}`),
      next: () => { nextCalled = true; return new Response('asset', { status: 200 }); },
    });
    assert.equal(response.status, 410, pathname);
    assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
    assert.equal(nextCalled, false);
  }
});

test('Pages deja pasar activos posteriores fuera de la lista retirada', async () => {
  const response = await onRequest({
    request: new Request('https://tbcourcompany.com/media/objects/new-cover-example.webp'),
    next: () => new Response('new public asset', { status: 200 }),
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'new public asset');
});
