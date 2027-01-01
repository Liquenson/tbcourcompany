import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { pagesLimit, sync, verifyPrepared, videoBudget } from '../scripts/media/derive.mjs';
import { hash, init, json, save } from '../scripts/media/files.mjs';
import { reviewItem } from '../scripts/media/review.mjs';
import { groups, inventory, run } from '../scripts/media/scan.mjs';

test('el presupuesto reserva AAC y margen y detiene los casos sin calidad suficiente', () => {
  const clip = { width:1080, height:1920, duration:80, fps:'50/1', audio:'aac' };
  const plan = videoBudget(clip);
  assert.equal(plan.bits, Math.floor(24 * 1024 ** 2 * 8 / clip.duration) - 128000);
  assert.equal(plan.edge,1280);
  assert.equal(videoBudget({ ...clip, audio:undefined }).bits, plan.bits + 128000);
  assert.equal(videoBudget({ ...clip, duration:32 }).edge,1920);
  for (const change of [{duration:600}, {fps:'0/0'}, {duration:NaN}, {fps:'240/1'}])
    assert.throws(() => videoBudget({ ...clip,...change }), {code:'VIDEO_REVIEW_REQUIRED'});
});

test('el derivado fotográfico aplica Inter Light sin tocar el original y conserva el encuadre', async () => {
  const dir=await mkdtemp(join(tmpdir(),'tbc-watermarked-photo-'));
  const root=join(dir,'state'), source=join(dir,'source');
  await init(root);
  const input=join(source,'portadas','landscape.png');
  await mkdir(join(source,'portadas'),{recursive:true});
  await sharp({create:{width:720,height:480,channels:3,background:'#25384a'}}).png().toFile(input);
  const before=await hash(input);
  const report={originals:await inventory(source,false)};
  assert.deepEqual(await sync(source,root,report,()=>{}),{prepared:1,reused:0});
  const [item]=(await json(join(root,'prepared.json'))).items;
  assert.equal(item.watermarkProfile,'tbc-watermark-v2');
  assert.equal(item.width,720);
  assert.equal(item.height,480);
  assert.equal(await hash(input),before);
  const result=await sharp(join(root,item.src)).raw().toBuffer({resolveWithObject:true});
  const region=[];
  for(let y=420;y<470;y++)for(let x=650;x<705;x++){
    const at=(y*result.info.width+x)*result.info.channels;
    region.push(result.data[at],result.data[at+1],result.data[at+2]);
  }
  assert.ok(region.some((value,index)=>index%3===0&&value>150),'el watermark appears near the lower-right safe margin');
  assert.deepEqual(await sync(source,root,report,()=>{}),{prepared:1,reused:1});
});

test('el MP4 excedido se rehace desde la fuente, se conserva su respaldo y se reutiliza el nuevo', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-pages-'));
  const root = join(dir,'state');
  const source = join(dir,'source');
  await init(root);
  for (const [group] of groups) await mkdir(join(source,group), {recursive:true});
  const input = join(source,groups[3][0],'clip.mp4');
  await run('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=25:d=2',
    '-f','lavfi','-i','sine=frequency=440:duration=2','-c:a','aac','-c:v','libx264','-threads','1',input]);
  const report = { originals:await inventory(source,false) };
  const [file] = report.originals;
  await sync(source,root,report,()=>{});
  const index = join(root,'prepared.json');
  const [item] = (await json(index)).items;
  // La simulación previa no es decodificable. La única entrada válida es el original.
  const bytes = Buffer.alloc(pagesLimit + 1);
  const src = 'objects/' + createHash('sha256').update(bytes).digest('hex') + '.mp4';
  await writeFile(join(root,src),bytes);
  const oversized = { ...item,src };
  const legacy = join(root,'cache','web-v1-' + item.id + '.json');
  const cache = join(root,'cache','pages-v1-' + item.id + '.json');
  await save(legacy,oversized);
  await save(cache,oversized);
  await save(index,{version:1,items:[oversized]});
  const previous = await hash(index);
  await assert.rejects(verifyPrepared(root,oversized,file), {code:'PAGES_SIZE_LIMIT'});
  const blocked = { originals:[{ ...file,duration:600 }] };
  await assert.rejects(sync(source,root,blocked), {code:'VIDEO_REVIEW_REQUIRED'});
  assert.equal(await hash(index),previous);
  assert.deepEqual(await sync(source,root,report,()=>{}), {prepared:1,reused:0});
  const [next] = (await json(index)).items;
  await reviewItem(root,next,file);
  assert.ok((await stat(join(root,next.src))).size <= pagesLimit);
  assert.deepEqual(await json(legacy),oversized);
  const backups = (await readdir(join(root,'reports'))).filter(name=>name.endsWith('-prepared.json'));
  assert.equal(await hash(join(root,'reports',backups.at(-1))),previous);
  assert.equal(await hash(join(root,src)),src.slice(8,72));
  assert.equal(await hash(input),item.id);
  assert.deepEqual(await sync(source,root,report), {prepared:1,reused:1});
});
