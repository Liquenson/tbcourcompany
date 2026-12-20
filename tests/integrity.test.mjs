import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { hash, init, json, save } from '../scripts/media/files.mjs';
import { groups, inventory, probe, run } from '../scripts/media/scan.mjs';
import { sync } from '../scripts/media/derive.mjs';

test('un directorio padre enlazado no recibe directorios, registros ni lecturas', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-links-'));
  const target = join(dir, 'source');
  const link = join(dir, 'redirect');
  await mkdir(target);
  await writeFile(join(target, 'input'), 'fixture');
  await symlink(target, link);
  await assert.rejects(init(join(link, 'state')), /enlaces/);
  await assert.rejects(save(join(link, 'state.json'), {}), /enlaces/);
  await assert.rejects(hash(join(link, 'input')), /archivo normal/);
  assert.deepEqual(await readdir(target), ['input']);
});

test('un contenedor falso no incorpora un vídeo externo al inventario', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-container-'));
  await run('ffmpeg', ['-v','error','-f','lavfi','-i','color=s=128x72:r=25:d=1',
    '-c:v','libx264','-threads','1',join(dir,'video.mp4')]);
  const list = join(dir, 'playlist.mp4');
  await writeFile(list, 'ffconcat version 1.0\nfile video.mp4\n');
  await assert.rejects(probe(list, 'video'));
});

test('la caché con dimensiones corruptas se repara sin perder el índice anterior', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-cache-'));
  const root = join(dir, 'state');
  const source = join(dir, 'source');
  await init(root);
  for (const [group] of groups) await mkdir(join(source, group), { recursive: true });
  const file = join(source, groups[0][0], 'image.png');
  await sharp({ create: { width:80, height:120, channels:3, background:'orange' } }).png().toFile(file);
  const report = { originals: await inventory(source, false) };
  await sync(source, root, report, () => {});
  const before = await json(join(root, 'prepared.json'));
  const [item] = before.items;
  await save(join(root, 'cache', 'web-v1-' + item.id + '.json'), { ...item, width: 0 });
  assert.deepEqual(await sync(source, root, report, () => {}), { prepared:1, reused:0 });
  assert.deepEqual(await json(join(root, 'prepared.json')), before);
  assert.equal(await hash(file), item.id);
});
