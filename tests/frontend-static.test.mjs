import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { getArchiveEntries } from '../src/lib/archive.ts';
import { allowCatalog } from '../src/lib/catalog.ts';

test('solo se permite el simulador de catálogo en bucle local', () => {
  const url = new URL('https://media.tbcourcompany.com/catalog.json');
  const local = new URL('http://127.0.0.1:4891/catalog.json');
  const hostname = 'tbcourcompany.com';
  assert.equal(allowCatalog(url, hostname), false);
  assert.equal(allowCatalog(new URL('https://example.org/catalog.json'), hostname), false);
  assert.equal(allowCatalog(local, hostname), false);
  assert.equal(allowCatalog(local, '127.0.0.1'), true);
});

test('archivo estático con alta por SHA, sustitución con ficha estable y errores bloqueantes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-static-'));
  const gallery = join(dir, 'galeria/fotografias/vertical');
  await mkdir(gallery, { recursive: true });
  await mkdir(join(dir, 'media/objects'), { recursive: true });
  const catalog = items => writeFile(join(dir, 'media/catalog.json'), JSON.stringify({ version: 1, items }));
  async function photo(background) {
    const width = 32, height = 48;
    const bytes = await sharp({ create: { width, height, channels: 3, background } }).webp().toBuffer();
    const id = createHash('sha256').update(bytes).digest('hex');
    const src = 'objects/' + id + '.webp';
    await writeFile(join(dir, 'media', src), bytes);
    return { bytes, item: { id, type: 'photo', orientation: 'vertical', title: background, width, height, src, thumb: src } };
  }
  const original = await photo('red');
  await writeFile(join(gallery, 'test.webp'), original.bytes);
  await catalog([]);
  const [legacy] = getArchiveEntries(dir);
  const added = (await photo('blue')).item;
  const replaced = { ...(await photo('green')).item, replaces: legacy.src };
  await catalog([added, replaced]);
  const entries = getArchiveEntries(dir);
  assert.equal(entries.length, 2);
  assert.equal(entries.find(entry => entry.slug === added.id).thumb, '/media/' + added.thumb);
  assert.equal(entries.find(entry => entry.slug === legacy.slug).src, '/media/' + replaced.src);
  await catalog([original.item]);
  assert.throws(() => getArchiveEntries(dir), /duplicado/);
  await catalog([{ ...added, replaces: '/galeria/fotografias/vertical/ausente.webp' }]);
  assert.throws(() => getArchiveEntries(dir), /Sustitución/);
  await catalog([{ ...added, thumb: 'objects/' + '0'.repeat(64) + '.webp' }]);
  assert.throws(() => getArchiveEntries(dir), { code: 'ENOENT' });
  await catalog([]);
  await writeFile(join(gallery, '_test.webp'), (await photo('white')).bytes);
  assert.throws(() => getArchiveEntries(dir), /misma URL/);
});
