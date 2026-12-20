import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyFile, mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { init, hash, save, json } from '../scripts/media/files.mjs';
import { groups, run, scan } from '../scripts/media/scan.mjs';
import { sync } from '../scripts/media/derive.mjs';
import { compare } from '../scripts/media/compare.mjs';
import { approved, publish, upload } from '../scripts/media/publish.mjs';

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-test-'));
  const root = join(dir,'state');
  const source = join(dir,'source');
  const gallery = join(dir,'legacy');
  await init(root);
  for (const [a,b] of groups) {
    await mkdir(join(source,a), { recursive: true });
    await mkdir(join(gallery,b), { recursive: true });
  }
  const input = join(source,groups[0][0],'privada con ñ.jpg');
  await sharp({ create: { width: 120, height: 80, channels: 3, background: '#efcc87' } })
    .withMetadata({ orientation: 6 }).jpeg().toFile(input);
  await copyFile(input, join(source,groups[0][0],'z.jpg'));
  await sharp(input).autoOrient().webp().toFile(join(gallery,groups[0][1],'privada con ñ.webp'));
  const report = await scan(source,gallery);
  await sync(source,root,report,()=>{});
  const prepared = await json(join(root,'prepared.json'));
  return { source, gallery, input, root, report, prepared, item: prepared.items[0] };
}

test('EXIF, duplicados, coincidencia visual, caché y reparación', async () => {
  const { root, source, gallery, input, report, item } = await fixture();
  assert.equal(report.originals[1].duplicate, true);
  assert.equal(report.matches[0].status,'candidate');
  assert.equal((await compare(source,gallery,report))[0].similar,true);
  assert.equal(item.orientation,'vertical');
  assert.equal(item.width,80);
  assert.equal(item.height,120);
  assert.equal((await sharp(join(root,item.src)).metadata()).exif,undefined);
  assert.deepEqual(await sync(source,root,await scan(source,gallery,report)),{ prepared:1, reused:1 });
  await writeFile(join(root,item.src),'damage');
  assert.equal((await sync(source,root,report)).reused,0);
  assert.equal(await hash(input),item.id);
  assert.equal(await hash(join(root,item.src)),item.src.slice(8,72));
});

test('vídeo, duración, miniatura y fuente intacta', async () => {
  const { root,source,gallery } = await fixture();
  const file = join(source,groups[3][0],'fixture.mov');
  await run('ffmpeg',['-v','error','-f','lavfi','-i','color=s=128x72:r=25:d=1','-c:v','libx264',file]);
  const before = await hash(file);
  const report = await scan(source,gallery);
  await sync(source,root,report);
  const item = (await json(join(root,'prepared.json'))).items.find(x => x.type === 'video');
  assert.equal(item.width,128);
  assert.equal(item.height,72);
  assert.equal((await sharp(join(root,item.thumb)).metadata()).format,'webp');
  assert.equal(await hash(file),before);
});

test('fuente inaccesible, rutas enlazadas y archivo dañado no sustituyen el catálogo', async () => {
  const { root,source,gallery,input } = await fixture();
  const before = await hash(join(root,'prepared.json'));
  await assert.rejects(scan(join(root,'missing'),gallery));
  await symlink(input,join(source,groups[0][0],'link.jpg'));
  await assert.rejects(scan(source,gallery),/Enlace/);
  const other = await fixture();
  await writeFile(other.input,'damaged');
  await assert.rejects(scan(other.source,other.gallery));
  assert.equal(await hash(join(root,'prepared.json')),before);
  await symlink(source,join(root,'link'));
  await assert.rejects(init(join(root,'link')));
});

test('lista explícita por SHA y derivado, simulación sin secretos, sin fugas', async () => {
  const { root,report,item,prepared } = await fixture();
  await assert.rejects(publish(root,report,false));
  const decision = { id:item.id, title:'Obra uno', src:item.src, thumb:item.thumb };
  for (const changes of [{id:'f'.repeat(64)}, {src:'../secret'}, {title:''}, {replaces:'https://example.org'}])
    assert.throws(() => approved(prepared,[{ ...decision, ...changes }],report));
  assert.throws(() => approved(prepared,[decision,decision],report));
  await save(join(root,'approved.json'), [decision]);
  assert.deepEqual(await publish(root,report,false),{ dryRun:true, approved:1 });
  const body = await readFile(join(root,'catalog.json'),'utf8');
  assert.ok(!body.includes(item.id) && !body.includes('privada'));
  assert.equal(JSON.parse(body).items[0].title,'Obra uno');
});

test('fallo de transferencia, reanudación, publicación condicional al final e idempotencia', async () => {
  const { root,report,prepared,item } = await fixture();
  const catalog = approved(prepared,[{ ...item,title:'Obra' }],report);
  const stored = new Map([['catalog.json',{ ETag:'old' }]]);
  const puts = [];
  let fail = true;
  const client = {
    async send(command) {
      const { Key, Body, IfMatch, IfNoneMatch, Metadata } = command.input;
      if (command.constructor.name === 'HeadObjectCommand') {
        if (stored.has(Key)) return stored.get(Key);
        throw Object.assign(Error(),{ $metadata:{ httpStatusCode:404 } });
      }
      if (Key === 'catalog.json') assert.equal(IfMatch,'old');
      else assert.equal(IfNoneMatch,'*');
      let length = 0;
      for await (const chunk of Body) length += chunk.length;
      if (Key === item.thumb && fail) throw Error('interrupción');
      puts.push(Key);
      stored.set(Key,{ Metadata,ContentLength:length,ETag:'new' });
    },
  };
  const send = () => upload(root,catalog,{client,bucket:'test'});
  await assert.rejects(send(),/interrupción/);
  assert.equal(stored.get('catalog.json').ETag,'old');
  fail = false;
  assert.deepEqual(await send(),{uploaded:1,changed:true});
  assert.deepEqual(await send(),{uploaded:0,changed:false});
  assert.deepEqual(puts,[item.src,item.thumb,'catalog.json']);
});

test('SDK S3 contra servidor HTTP de bucle local, sin credenciales reales', async () => {
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  const { S3Client } = await import('@aws-sdk/client-s3');
  const { root,report,prepared,item } = await fixture();
  const catalog = approved(prepared,[{ ...item,title:'Obra' }],report);
  const stored = new Map();
  const server = createServer(async (req,res) => {
    const key = req.url.split('?')[0];
    const current = stored.get(key);
    if (req.method === 'HEAD') {
      if (!current) res.writeHead(404);
      else res.writeHead(200,{ ETag:'"etag"', 'Content-Length':current.body.length,
        'x-amz-meta-sha256':current.id });
    } else if (req.method === 'PUT' && (current ? req.headers['if-match'] === '"etag"' : req.headers['if-none-match'] === '*')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      stored.set(key,{ id:req.headers['x-amz-meta-sha256'],body:Buffer.concat(chunks) });
      res.writeHead(200);
    } else res.writeHead(412);
    res.end();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const client = new S3Client({ region:'auto', forcePathStyle:true, requestChecksumCalculation:'WHEN_REQUIRED',
    endpoint:'http://127.0.0.1:' + server.address().port, credentials:{accessKeyId:'fixture',secretAccessKey:'fixture'} });
  try {
    assert.equal((await upload(root,catalog,{client,bucket:'test'})).uploaded,2);
    catalog.items[0].title = 'Segundo título';
    assert.deepEqual(await upload(root,catalog,{client,bucket:'test'}),{uploaded:0,changed:true});
    assert.equal(JSON.parse(stored.get('/test/catalog.json').body).items[0].title,'Segundo título');
    assert.equal(stored.size,3);
  } finally {
    client.destroy();
    server.close();
  }
});
