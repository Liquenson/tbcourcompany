import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyFile, mkdtemp, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { hash, init } from '../scripts/media/files.mjs';
import { run } from '../scripts/media/scan.mjs';
import { compareAligned, reviewItem } from '../scripts/media/review.mjs';

test('La revisión valida las dimensiones, el contenido y los metadatos de la miniatura', async () => {
  const root = await mkdtemp(join(tmpdir(),'tbc-review-'));
  await init(root);
  async function store(image) {
    const bytes = await image.webp().toBuffer();
    const key = 'objects/' + createHash('sha256').update(bytes).digest('hex') + '.webp';
    await writeFile(join(root,key),bytes);
    return key;
  }
  const image = sharp({ create:{ width:80,height:120,channels:3,background:'orange' } });
  const original = { type:'photo',orientation:'vertical',id:'a'.repeat(64),width:80,height:120 };
  const src = await store(image.clone());
  const thumb = await store(image.clone().resize(40));
  const item = { ...original,src,thumb,watermarkProfile:'tbc-watermark-v2' };
  assert.equal((await reviewItem(root,item,original)).thumb.width,40);
  await assert.rejects(reviewItem(root,{ ...item, width:78 },original),{ code:'CATALOG_DIMENSIONS' });
  const privateThumb = await store(image.clone().resize(40).withMetadata());
  await assert.rejects(reviewItem(root,{ ...item, thumb:privateThumb },original),{ code:'IMAGE_METADATA' });
  await writeFile(join(root,thumb),'invalid');
  await assert.rejects(reviewItem(root,item,original),/corrupto/);
});

test('El análisis temporal compara siete fotogramas de prueba e identifica contenido diferente', async () => {
  const root = await mkdtemp(join(tmpdir(),'tbc-frames-'));
  const [a,b] = await Promise.all(['red','blue'].map(async color => {
    const file = join(root,color + '.mp4');
    await run('ffmpeg',['-v','error','-f','lavfi','-i','color=c=' + color + ':s=128x72:r=25:d=1',
      '-c:v','libx264','-threads','1',file]);
    return file;
  }));
  const equal = await compareAligned(a,a);
  assert.equal(equal.scores.length,7);
  assert.equal(equal.similar,true);
  assert.equal((await compareAligned(a,b)).similar,false);
});

test('La revisión rechaza etiquetas privadas incluso en un campo normal del MP4', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tbc-tags-'));
  await init(root);
  const file = join(root, 'sample.mp4');
  await run('ffmpeg', ['-v','error','-f','lavfi','-i','color=s=128x72:r=25:d=1',
    '-metadata:s:v:0','handler_name=private','-c:v','libx264','-threads','1','-movflags','+faststart',file]);
  const src = 'objects/' + await hash(file) + '.mp4';
  const bytes = await sharp({ create:{width:128,height:72,channels:3,background:'orange'} }).webp().toBuffer();
  const thumb = 'objects/' + createHash('sha256').update(bytes).digest('hex') + '.webp';
  await copyFile(file, join(root,src));
  await writeFile(join(root,thumb),bytes);
  const video = { type:'video',id:'a'.repeat(64),orientation:'horizontal',width:128,height:72,duration:1 };
  await assert.rejects(reviewItem(root, { ...video,src,thumb }, video), { code:'VIDEO_METADATA' });
});
