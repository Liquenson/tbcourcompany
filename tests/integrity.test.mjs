import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rename, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { hash, init, json, save } from '../scripts/media/files.mjs';
import { groups, inventory, probe, run } from '../scripts/media/scan.mjs';
import { sync } from '../scripts/media/derive.mjs';
import { sourceRootError } from '../scripts/media/plan.mjs';

test('una raíz sin procedencia exige reconciliación explícita antes de planificar', () => {
  assert.equal(sourceRootError({ originals:[{id:'a'}] },'/new/source'),'SOURCE_ROOT_UNVERIFIED');
  assert.equal(sourceRootError({ sourceRoot:'/old/source',originals:[] },'/new/source'),'SOURCE_ROOT_CHANGED');
  assert.equal(sourceRootError({ sourceRoot:'/same/source',originals:[{id:'a'}] },'/same/source'),null);
  assert.equal(sourceRootError({},'/new/source'),null);
});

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

test('el inventario omite AppleDouble y pone un MP4 inválido en revisión sin abortar', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-auxiliary-'));
  await sharp({ create:{ width:80, height:120, channels:3, background:'orange' } })
    .png().toFile(join(dir,'camera.png'));
  await writeFile(join(dir,'._camera.ARW'),Buffer.from([0x00,0x05,0x16,0x07,0,0,0,0]));
  await writeFile(join(dir,'._clip.mp4'),Buffer.from([0x00,0x05,0x16,0x07,0,0,0,0]));
  await writeFile(join(dir,'broken.mp4'),Buffer.from('not an MP4 container'));
  const rows=await inventory(dir,false);
  const auxiliary=rows.filter(row=>row.skip==='auxiliary');
  const invalid=rows.find(row=>row.path==='broken.mp4');
  assert.equal(rows.length,4);
  assert.equal(auxiliary.length,2);
  assert.equal(invalid.skip,'review');
  assert.equal(invalid.scanIssue,'invalid-media');
  assert.equal(rows.find(row=>row.path==='camera.png').skip,undefined);
});

test('el alta incremental revalida el destino y el original aunque la caché sea válida', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-boundary-'));
  const source = join(dir, 'source');
  for (const [group] of groups) await mkdir(join(source, group), { recursive:true });
  const input = join(source, groups[0][0], 'synthetic.png');
  await sharp({ create:{ width:320, height:480, channels:3, background:'orange' } }).png().toFile(input);
  const report = { originals:await inventory(source,false) };
  const before = await readdir(source, { recursive:true });
  for (const name of ['work','objects']) {
    const root = join(dir, 'state-' + name);
    await init(root);
    await rename(join(root,name), join(root,name + '-backup'));
    await symlink(source, join(root,name));
    await assert.rejects(sync(source,root,report,()=>{}), /enlaces/);
    assert.deepEqual(await readdir(source, { recursive:true }),before);
    assert.equal(await json(join(root,'prepared.json'),null),null);
  }
  const root = join(dir,'state');
  await init(root);
  assert.deepEqual(await sync(source,root,report,()=>{}), { prepared:1, reused:0 });
  const index = await hash(join(root,'prepared.json'));
  assert.equal(await hash(input),report.originals[0].id);
  await rename(input,join(dir,'moved.png'));
  await symlink(join(dir,'moved.png'),input);
  await assert.rejects(sync(source,root,report,()=>{}),{ code:'UNSAFE_SOURCE' });
  assert.equal(await hash(join(root,'prepared.json')),index);
});

test('la caché con dimensiones corruptas se repara sin perder el índice anterior', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-cache-'));
  const root = join(dir, 'state');
  const source = join(dir, 'source');
  await init(root);
  for (const [group] of groups) await mkdir(join(source, group), { recursive: true });
  const file = join(source, groups[0][0], 'image.png');
  await sharp({ create: { width:320, height:480, channels:3, background:'orange' } }).png().toFile(file);
  const report = { originals: await inventory(source, false) };
  await sync(source, root, report, () => {});
  const before = await json(join(root, 'prepared.json'));
  const [item] = before.items;
  await save(join(root, 'cache', 'web-v1-' + item.id + '.json'), { ...item, width: 0 });
  assert.deepEqual(await sync(source, root, report, () => {}), { prepared:1, reused:0 });
  assert.deepEqual(await json(join(root, 'prepared.json')), before);
  assert.equal(await hash(file), item.id);
});
