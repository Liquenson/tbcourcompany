import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { getArchiveEntries } from '../src/lib/archive.ts';
import { allowCatalog, defaultMediaCatalogUrl } from '../src/lib/catalog.ts';
import { checkBuild, checkLegacy, preparePublic, requireCatalogApproval } from '../scripts/media/pages-check.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('solo se permite el catálogo remoto desde los orígenes multimedia explícitos o el bucle local', () => {
  const url = new URL('https://media.tbcourcompany.com/catalog.json');
  const worker = new URL(defaultMediaCatalogUrl);
  const local = new URL('http://127.0.0.1:4891/catalog.json');
  assert.equal(allowCatalog(url, 'tbcourcompany.com'), true);
  assert.equal(allowCatalog(worker, 'tbcourcompany.com'), true);
  assert.equal(allowCatalog(new URL('https://example.org/catalog.json'), 'tbcourcompany.com'), false);
  assert.equal(allowCatalog(new URL(defaultMediaCatalogUrl + '?x=1'), 'tbcourcompany.com'), false);
  assert.equal(allowCatalog(local, 'tbcourcompany.com'), false);
  assert.equal(allowCatalog(local, '127.0.0.1'), true);
});

test('el archivo solo usa el catálogo y comprueba SHA de cada derivado; ignora la carpeta heredada', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tbc-static-'));
  const media = join(root, 'media');
  const objects = join(media, 'objects');
  const legacy = join(root, 'galeria/fotografias/vertical');
  await mkdir(objects, { recursive:true });
  await mkdir(legacy, { recursive:true });
  await writeFile(join(legacy, 'still-public.webp'), 'unapproved fixture');
  const catalogFile = join(media, 'catalog.json');
  const saveCatalog = items => writeFile(catalogFile, JSON.stringify({ version:1, items }));
  await saveCatalog([]);
  assert.deepEqual(getArchiveEntries(root), []);

  const bytes = await sharp({ create:{ width:32, height:48, channels:3, background:'navy' } }).webp().toBuffer();
  const id = sha(bytes);
  await writeFile(join(objects, id + '.webp'), bytes);
  const item = { id, type:'photo', orientation:'vertical', title:'Aprobación de prueba', width:32, height:48,
    src:'objects/' + id + '.webp', thumb:'objects/' + id + '.webp' };
  await saveCatalog([item]);
  const entries = getArchiveEntries(root);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].src, '/media/objects/' + id + '.webp');
  assert.equal(entries[0].slug, id);
  await writeFile(join(objects, id + '.webp'), Buffer.from('tampered'));
  assert.throws(() => getArchiveEntries(root), /SHA-256/);
});

test('staging público excluye galería heredada y bloquea un catálogo no autorizado', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tbc-safe-public-'));
  const source = join(root, 'public');
  const target = join(root, 'cache/safe');
  await mkdir(join(root, 'cache'), { recursive:true });
  await mkdir(join(source, 'images'), { recursive:true });
  await mkdir(join(source, 'media'), { recursive:true });
  await mkdir(join(source, 'galeria'), { recursive:true });
  for (const [name, content] of [['favicon.svg','<svg/>'], ['robots.txt','User-agent: *'],
    ['_headers','X-Content-Type-Options: nosniff'],
    ['_routes.json','{"version":1,"include":["/galeria","/galeria/*","/media/objects/*"],"exclude":[]}\n'],
    ['tbc-design-system.css',':root{color-scheme:dark}\n'],
    ['images/tbc-logo.svg','<svg/>']])
    await writeFile(join(source, name), content);
  await writeFile(join(source, 'galeria/unapproved.jpg'), Buffer.alloc(300));
  await writeFile(join(source, 'media/catalog.json'), '{"version":1,"items":[]}\n');
  const stage = await preparePublic(source, target);
  assert.equal(stage.files, 0);
  await assert.rejects(readFile(join(target, 'galeria/unapproved.jpg')), { code:'ENOENT' });
  assert.equal((await checkBuild(target)).additions, 0);
  await writeFile(join(target, '_routes.json'), '{"version":1,"include":["/*"],"exclude":[]}\n');
  await assert.rejects(checkBuild(target), { code:'FUNCTION_ROUTES' });
  await writeFile(join(target, '_routes.json'), '{"version":1,"include":["/galeria","/galeria/*"],"exclude":[]}\n');
  await assert.rejects(checkBuild(target), { code:'FUNCTION_ROUTES' });
  await writeFile(join(target, '_routes.json'), '{"version":1,"include":["/galeria","/galeria/*"],"exclude":[]}\n');
  await mkdir(join(target, 'galeria'), { recursive:true });
  await writeFile(join(target, 'galeria/unapproved.jpg'), Buffer.alloc(300));
  await assert.rejects(checkLegacy(join(target, 'galeria')), { code:'UNAPPROVED_LEGACY_MEDIA' });

  const digest = 'a'.repeat(64);
  assert.throws(() => requireCatalogApproval({ items:[{ id:digest }] }, digest, 'b'.repeat(64)),
    { code:'MEDIA_APPROVAL_REQUIRED' });
  assert.equal(requireCatalogApproval({ items:[{ id:digest }] }, digest, digest), true);
});

test('el staging solo admite medios cuyo catálogo coincide con una autorización SHA explícita', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tbc-approved-stage-'));
  const source = join(root, 'public');
  const target = join(root, 'cache/safe');
  await mkdir(join(root, 'cache'), { recursive:true });
  await mkdir(join(source, 'images'), { recursive:true });
  await mkdir(join(source, 'media/objects'), { recursive:true });
  for (const [name, content] of [['favicon.svg','<svg/>'], ['robots.txt','User-agent: *'],
    ['_routes.json','{"version":1,"include":["/galeria","/galeria/*","/media/objects/*"],"exclude":[]}\n'],
    ['tbc-design-system.css',':root{color-scheme:dark}\n'],
    ['images/tbc-logo.svg','<svg/>']]) await writeFile(join(source, name), content);
  const bytes = await sharp({ create:{ width:24,height:40,channels:3,background:'gold' } }).webp().toBuffer();
  const id = sha(bytes);
  await writeFile(join(source, 'media/objects/' + id + '.webp'), bytes);
  const catalog = { version:1, items:[{ id,type:'photo',orientation:'vertical',width:24,height:40,
    title:'Derivado aprobado de prueba',src:'objects/' + id + '.webp',thumb:'objects/' + id + '.webp' }] };
  const catalogFile = join(source, 'media/catalog.json');
  await writeFile(catalogFile, JSON.stringify(catalog,null,2) + '\n');
  const digest = sha(await readFile(catalogFile));
  await assert.rejects(preparePublic(source, target), { code:'MEDIA_APPROVAL_REQUIRED' });
  const previous = process.env.TBC_PAGES_APPROVED_CATALOG_SHA256;
  process.env.TBC_PAGES_APPROVED_CATALOG_SHA256 = digest;
  try {
    assert.equal((await preparePublic(source, target)).files, 1);
    assert.equal((await checkBuild(target)).additions, 1);
  } finally {
    if (previous === undefined) delete process.env.TBC_PAGES_APPROVED_CATALOG_SHA256;
    else process.env.TBC_PAGES_APPROVED_CATALOG_SHA256 = previous;
  }
});

test('la salida rechaza referencias a rutas multimedia heredadas', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tbc-output-scan-'));
  await mkdir(join(root, 'media'), { recursive:true });
  await writeFile(join(root, 'media/catalog.json'), '{"version":1,"items":[]}\n');
  await writeFile(join(root, '_routes.json'), '{"version":1,"include":["/galeria","/galeria/*","/media/objects/*"],"exclude":[]}\n');
  await writeFile(join(root, 'index.html'), '<img src="/galeria/fotografias/vertical/private.webp">');
  await assert.rejects(checkBuild(root), { code:'UNAPPROVED_MEDIA_REFERENCE' });
});
