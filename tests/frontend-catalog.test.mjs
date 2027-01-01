import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCatalog, readCatalogResponse } from '../src/lib/catalog.ts';

const url = new URL('https://media.tbcourcompany.com/catalog.json');
const id = 'a'.repeat(64);
const photo = { id, title: 'Silueta nº 1', type: 'photo', orientation: 'vertical', width: 320, height: 640,
  src: 'objects/' + id + '.webp', thumb: 'objects/' + 'b'.repeat(64) + '.webp' };
const parse = items => parseCatalog({ version: 1, items }, url);

test('contrato de catálogo público, identidad, duplicados y orientación', () => {
  assert.deepEqual(parse([]), []);
  assert.equal(parse([photo])[0].src, url.origin + '/' + photo.src);
  assert.equal(parse([{ ...photo, featured:true }])[0].featured, true);
  assert.throws(() => parse([{ ...photo, featured:'yes' }]));
  assert.throws(() => parse([{ ...photo, type:'video', orientation:'horizontal', width:640, height:320, featured:true,
    src:'objects/'+id+'.mp4' }]));
  for (const change of [{ id: 'b'.repeat(64) }, { title: '' }, { orientation: 'horizontal' },
    { thumb: '//example.org/x.webp' }, { src: '../x.webp' }, { path: 'privado' },
    { replaces: '/galeria/videos/vertical/x.mp4' }]) {
    assert.throws(() => parse([{ ...photo, ...change }]));
  }
  assert.throws(() => parse([photo, photo]));
  assert.throws(() => parseCatalog({ version: 1, items: [], originals: [] }, url));
});

test('descarga JSON acotada sin fiarse de la cabecera de tamaño', async () => {
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  const read = body => readCatalogResponse(new Response(body, { headers }), url);
  const bytes = new TextEncoder().encode(JSON.stringify({ version: 1, items: [photo] }));
  const body = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  assert.deepEqual(await read(body), parse([photo]));
  await assert.rejects(read(new Uint8Array(8 * 1024 * 1024 + 1)), /grande/);
  await assert.rejects(read(Uint8Array.of(255)));
  await assert.rejects(readCatalogResponse(new Response('{}'), url), /no disponible/);
});
