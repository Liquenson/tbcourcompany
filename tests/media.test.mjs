import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { guardInventory, plan } from '../scripts/media/plan.mjs';
import { r2, probeBucket } from '../scripts/media/r2.mjs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyFile, mkdir, mkdtemp, readFile, stat, symlink, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { init, hash, save, json } from '../scripts/media/files.mjs';
import { groups, run, scan } from '../scripts/media/scan.mjs';
import { sync } from '../scripts/media/derive.mjs';
import { compare } from '../scripts/media/compare.mjs';
import { approved, publish, upload } from '../scripts/media/publish.mjs';
import { grantPhotoBatch, mergePhotoCatalog } from '../scripts/media/worker-stage-photos.mjs';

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
  await sharp({ create: { width: 320, height: 240, channels: 3, background: '#efcc87' } })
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
  assert.equal(item.width,240);
  assert.equal(item.height,320);
  assert.equal((await sharp(join(root,item.src)).metadata()).exif,undefined);
  assert.deepEqual(await sync(source,root,await scan(source,gallery,report)),{ prepared:1, reused:1 });
  await writeFile(join(root,item.src),'damage');
  assert.equal((await sync(source,root,report)).reused,0);
  assert.equal(await hash(input),item.id);
  assert.equal(await hash(join(root,item.src)),item.src.slice(8,72));
});

test('inventario plano privado clasifica por tipo y orientación sin galería heredada', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tbc-flat-'));
  const source = join(dir,'source');
  await mkdir(source);
  await sharp({ create: { width: 48, height: 96, channels: 3, background: '#674433' } })
    .png().toFile(join(source,'portrait.png'));
  await sharp({ create: { width: 96, height: 48, channels: 3, background: '#335577' } })
    .png().toFile(join(source,'landscape.png'));
  const report = await scan(source,join(dir,'no-legacy-gallery'));
  assert.equal(report.originals.length,2);
  assert.equal(report.published.length,0);
  assert.deepEqual(report.originals.map(x => x.section).sort(),['fotografias/horizontal','fotografias/vertical']);
  assert.equal(report.originals.every(x => !x.skip),true);
});

test('prepara fotografías en lotes, admite cuadrados, conserva categorías de duplicados y omite vídeo', async () => {
  const dir=await mkdtemp(join(tmpdir(),'tbc-photo-batches-'));
  const source=join(dir,'source'), root=join(dir,'private'), gallery=join(dir,'legacy');
  await mkdir(join(source,'modelos'),{recursive:true});
  await mkdir(join(source,'portadas'),{recursive:true});
  await mkdir(join(source,'paisajes'),{recursive:true});
  await mkdir(join(source,'video'),{recursive:true});
  await init(root);
  await sharp({create:{width:80,height:140,channels:3,background:'#345678'}}).png().toFile(join(source,'modelos','vertical.png'));
  const square=join(source,'portadas','cuadrada.png');
  await sharp({create:{width:96,height:96,channels:3,background:'#987654'}}).png().toFile(square);
  await copyFile(square,join(source,'paisajes','repetida.png'));
  await sharp({create:{width:160,height:80,channels:3,background:'#789abc'}}).png().toFile(join(source,'paisajes','horizontal.png'));
  await writeFile(join(source,'video','no-transcodificar.mov'),'non-video test bytes');
  const report=await scan(source,gallery);
  assert.equal(report.originals.filter(f=>f.type==='photo'&&f.orientation==='square').length,2);
  assert.ok(report.originals.find(f=>f.path==='video/no-transcodificar.mov').skip);
  const photos={...report,originals:report.originals.filter(f=>f.type==='photo')};
  let state;
  for(let batch=0;batch<3;batch++){
    state=await sync(source,root,photos,()=>{},{types:['photo'],batchLimit:1});
    assert.equal(state.generated,1);
  }
  const prepared=await json(join(root,'prepared.json'));
  assert.equal(prepared.items.length,3);
  assert.equal(prepared.items.some(item=>item.type==='video'),false);
  const squareItem=prepared.items.find(item=>item.orientation==='square');
  assert.deepEqual(squareItem.categories,['paisajes','portadas']);
  assert.equal(prepared.items.every(item=>item.watermarkProfile==='tbc-watermark-v2'),true);
});

test('el catálogo fotográfico conserva las cuatro obras y limita Sobre nosotros a su página', () => {
  const oldId='a'.repeat(64), newId='b'.repeat(64), aboutId='c'.repeat(64);
  const previous={version:1,items:[{id:oldId,type:'photo',orientation:'horizontal',width:200,height:100,
    title:'Portada principal 01',src:`objects/${oldId}.webp`,thumb:`objects/${'d'.repeat(64)}.webp`} ]};
  const result=mergePhotoCatalog(previous,[
    {id:oldId,sourceSha256:'e'.repeat(64),type:'photo',orientation:'horizontal',width:200,height:100,
      src:`objects/${oldId}.webp`,thumb:`objects/${'d'.repeat(64)}.webp`,categories:['portadas-principales-web'],sequence:1},
    {id:newId,sourceSha256:'f'.repeat(64),type:'photo',orientation:'square',width:100,height:100,
      src:`objects/${newId}.webp`,thumb:`objects/${'1'.repeat(64)}.webp`,categories:['modelos-fotografias-vertical','portadas-principales-web'],sequence:2},
    {id:aboutId,sourceSha256:'2'.repeat(64),type:'photo',orientation:'vertical',width:100,height:200,
      src:`objects/${aboutId}.webp`,thumb:`objects/${'3'.repeat(64)}.webp`,categories:['sobre-nosotros'],sequence:3},
  ]);
  assert.equal(result.items.length,3);
  assert.equal(result.items.find(x=>x.id===oldId).title,'Portada principal 01');
  assert.deepEqual(result.items.find(x=>x.id===newId).categories,['modelos-fotografias-vertical','portadas-principales-web']);
  assert.equal(result.items.find(x=>x.id===newId).featured,true);
  assert.equal(result.items.find(x=>x.id===aboutId).aboutOnly,true);
  assert.ok(result.items.every(x=>x.type==='photo'));
  const noDuplicate=mergePhotoCatalog(previous,[
    {id:newId,sourceSha256:'f'.repeat(64),type:'photo',orientation:'square',width:100,height:100,
      src:`objects/${newId}.webp`,thumb:`objects/${'1'.repeat(64)}.webp`,categories:['portadas-principales-web'],sequence:2},
  ],new Set([oldId]),new Set(['f'.repeat(64)]));
  assert.equal(noDuplicate.items.length,0);
});

test('la autorización web agrupa SHA repetidos y conserva todas las categorías sin licenciar uso comercial', () => {
  const repeated='a'.repeat(64),inventory={originals:[
    {id:repeated,path:'portadas/one.png',type:'photo'},
    {id:repeated,path:'modelos/two.png',type:'photo',duplicate:true},
    {id:'b'.repeat(64),path:'video/clip.mov',type:'video'},
    {id:'c'.repeat(64),path:'aux/._bad.png',type:'photo',skip:'auxiliary'},
  ]};
  const grant=grantPhotoBatch(inventory,'d'.repeat(64),'Owner web declaration');
  assert.equal(grant.photos.length,1);
  assert.deepEqual(grant.photos[0].categories,['modelos','portadas']);
  assert.equal(grant.commercialLicensing,false);
  assert.equal(grant.externalEvidence,null);
});

test('preserves a prepared RAW preview without exposing or reprocessing the original', async () => {
  const dir=await mkdtemp(join(tmpdir(),'tbc-raw-cache-'));
  const source=join(dir,'source'), root=join(dir,'private');
  await mkdir(source); await init(root);
  const raw=join(source,'fixture.arw');
  await writeFile(raw,Buffer.from('private raw fixture'));
  const id=await hash(raw), fileStat=await stat(raw);
  const srcBytes=await sharp({create:{width:80,height:40,channels:3,background:'#987654'}}).webp().toBuffer();
  const thumbBytes=await sharp({create:{width:40,height:20,channels:3,background:'#876543'}}).webp().toBuffer();
  const srcKey='objects/'+createHash('sha256').update(srcBytes).digest('hex')+'.webp';
  const thumbKey='objects/'+createHash('sha256').update(thumbBytes).digest('hex')+'.webp';
  await writeFile(join(root,srcKey),srcBytes); await writeFile(join(root,thumbKey),thumbBytes);
  await save(join(root,'prepared.json'),{version:1,items:[{id,type:'photo',orientation:'horizontal',src:srcKey,thumb:thumbKey,
    width:80,height:40,watermarkProfile:'tbc-watermark-v2'}]});
  const result=await sync(source,root,{originals:[{id,path:'fixture.arw',size:fileStat.size,mtimeMs:fileStat.mtimeMs,
    type:'photo',orientation:'horizontal',width:100,height:50,skip:'raw'}]},()=>{});
  assert.deepEqual(result,{prepared:1,reused:1});
  assert.equal((await hash(raw)),id);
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
  const damaged = await scan(other.source,other.gallery);
  assert(damaged.originals.some(item=>item.scanIssue==='invalid-media'&&item.skip==='review'));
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
  const catalog = approved(prepared,[{ id:item.id, src:item.src, thumb:item.thumb, title:'Obra' }],report);
  const initial = Buffer.from(JSON.stringify({version:1,items:[]}));
  const stored = new Map([['catalog.json',{ ETag:'old', bytes:initial, ContentLength:initial.length,
    Metadata:{sha256:createHash('sha256').update(initial).digest('hex')} }]]);
  const puts = [];
  let fail = true;
  const client = {
    async send(command) {
      const { Key, Body, IfMatch, IfNoneMatch, Metadata } = command.input;
      if (command.constructor.name === 'GetObjectCommand') {
        const data = stored.get(Key);
        const Body = Readable.from([data.bytes]);
        Body.transformToByteArray = async () => data.bytes;
        return { ...data, Body };
      }
      if (command.constructor.name === 'HeadObjectCommand') {
        if (stored.has(Key)) return stored.get(Key);
        throw Object.assign(Error(),{ $metadata:{ httpStatusCode:404 } });
      }
      if (Key === 'catalog.json') assert.equal(IfMatch,'old');
      else assert.equal(IfNoneMatch,'*');
      const chunks = [];
      for await (const chunk of Body) chunks.push(Buffer.from(chunk));
      const bytes = Buffer.concat(chunks);
      if (Key === item.thumb && fail) throw Error('interrupción');
      puts.push(Key);
      stored.set(Key,{ Metadata,ContentLength:bytes.length,bytes,ETag:'new' });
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
  const catalog = approved(prepared,[{ id:item.id, src:item.src, thumb:item.thumb, title:'Obra' }],report);
  const stored = new Map();
  let concurrent = false;
  let lostResponse = false;
  let commits = 0;
  const server = createServer(async (req,res) => {
    const key = req.url.split('?')[0];
    const current = stored.get(key);
    if (req.method === 'GET') {
      if (!current) return res.writeHead(404,{'Content-Type':'application/xml'}).end('<Error><Code>NoSuchKey</Code></Error>');
      return res.writeHead(200,{ETag:'"etag"', 'Content-Length':current.body.length,
        'x-amz-meta-sha256':current.id}).end(current.body);
    }
    if (req.method === 'HEAD') {
      if (!current) res.writeHead(404);
      else res.writeHead(200,{ ETag:'"etag"', 'Content-Length':current.body.length,
        'x-amz-meta-sha256':current.id });
    } else if (req.method === 'PUT' && (current ? req.headers['if-match'] === '"etag"' : req.headers['if-none-match'] === '*')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (key === '/test/catalog.json') commits++;
      if (!concurrent) stored.set(key,{ id:req.headers['x-amz-meta-sha256'],body:Buffer.concat(chunks) });
      if (concurrent || lostResponse) {
        return res.writeHead(412,{'Content-Type':'application/xml'}).end('<Error><Code>PreconditionFailed</Code></Error>');
      }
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
    concurrent = true;
    catalog.items[0].title = 'Tercer título';
    await assert.rejects(upload(root,catalog,{client,bucket:'test'}),{ code:'CATALOG_CONFLICT' });
    assert.equal(commits,3);
    assert.equal(JSON.parse(stored.get('/test/catalog.json').body).items[0].title,'Segundo título');
    const checkpoint = join(root,'reports','last-verified.json');
    assert.equal((await json(checkpoint)).items[0].title,'Segundo título');
    concurrent = false;
    lostResponse = true;
    assert.deepEqual(await upload(root,catalog,{client,bucket:'test'}),{uploaded:0,changed:true});
    assert.equal((await json(checkpoint)).items[0].title,'Tercer título');
    lostResponse = false;
    const backup = stored.get('/test/catalog.json');
    stored.delete('/test/catalog.json');
    await assert.rejects(upload(root,catalog,{client,bucket:'test'}),/Falta el catálogo/);
    assert.equal(commits,4);
    stored.set('/test/catalog.json',backup);
    const changed = structuredClone(catalog);
    changed.items[0].id = '1'.repeat(64);
    changed.items[0].src = 'objects/' + changed.items[0].id + '.webp';
    await assert.rejects(upload(root,changed,{client,bucket:'test'}),/Retirada/);
    const key = '/test/' + item.src;
    stored.get(key).body[0] ^= 1;
    await assert.rejects(upload(root,catalog,{client,bucket:'test'}),/dañado/);
    stored.get('/test/catalog.json').body[0] ^= 1;
    await assert.rejects(upload(root,catalog,{client,bucket:'test'}),/Hash del catálogo/);
  } finally {
    client.destroy();
    server.close();
  }
});

test('plan sin mutación, baja local bloqueada y caché intacta', async () => {
  const { root,report } = await fixture();
  const before = await hash(join(root,'prepared.json'));
  const empty = { ...report, originals:[] };
  const lost = await plan(root,report,empty);
  assert.equal(lost.blocked,true);
  assert.equal(lost.totals.missing,2);
  assert.equal(lost.absent.length,1);
  await assert.rejects(guardInventory(root,report,empty),{code:'SOURCE_REMOVAL_BLOCKED'});
  await assert.rejects(sync('',root,empty),{code:'PREPARED_REMOVAL_BLOCKED'});
  const next = structuredClone(report);
  next.originals.push({ ...report.originals[0], path:'new.png', id:'0'.repeat(64) });
  const result = await plan(root,report,next);
  assert.deepEqual(result.totals,{ added:1, changed:0, missing:0, pending:1, reusable:1, skipped:1 });
  assert.equal(await hash(join(root,'prepared.json')),before);
});

test('el plan conserva preparados que siguen referenciados por el catálogo público',async()=>{
  const {root,report,prepared}=await fixture();
  const retained={...prepared.items[0],id:'a'.repeat(64)};
  await save(join(root,'prepared.json'),{...prepared,items:[...prepared.items,retained]});
  const withoutCatalog=await plan(root,report,report,[]);
  assert(withoutCatalog.absent.includes(retained.id));
  const withCatalog=await plan(root,report,report,[{src:retained.src,thumb:retained.thumb}]);
  assert(!withCatalog.absent.includes(retained.id));
  assert.equal(withCatalog.blocked,false);
});

test('preflight aislado, sin AWS por defecto ni pruebas de escritura', async () => {
  assert.throws(() => r2({ AWS_ACCESS_KEY_ID:'fixture',AWS_SECRET_ACCESS_KEY:'fixture' }));
  const env = { R2_ACCOUNT_ID:'a'.repeat(32), R2_BUCKET:'tbc-test', R2_ACCESS_KEY_ID:'fixture', R2_SECRET_ACCESS_KEY:'fixture' };
  assert.throws(() => r2({ ...env,R2_JURISDICTION:'invalid' }));
  for (const bucket of ['tbc-test','tbc-media']) {
    assert.throws(() => r2({ ...env,R2_BUCKET:bucket,R2_JURISDICTION:'eu' }),{code:'R2_TARGET_MISMATCH'});
  }
  const commands = [];
  const client = { async send(command) {
    commands.push(command.constructor.name);
    if (command.input.Key) throw Object.assign(Error(),{name:'NoSuchKey',$metadata:{httpStatusCode:404}});
    return {};
  }};
  assert.deepEqual(await probeBucket({ client, bucket:'fixture' }),{listing:true,catalog:'absent',write:'untested'});
  assert.deepEqual(commands,['ListObjectsV2Command','GetObjectCommand']);
});

test('reintento transitorio con flujo nuevo y fallo permanente sin escritura del catálogo', async () => {
  const {root,report,prepared,item} = await fixture();
  const catalog = approved(prepared,[{ id:item.id, src:item.src, thumb:item.thumb, title:'Obra' }],report);
  let attempts = 0;
  const client = { async send(command) {
    if (command.input.Key === 'catalog.json') {
      assert.equal(command.constructor.name,'GetObjectCommand');
      throw Object.assign(Error(),{name:'NoSuchKey',$metadata:{httpStatusCode:404}});
    }
    if (command.constructor.name === 'HeadObjectCommand')
      throw Object.assign(Error(),{$metadata:{httpStatusCode:404}});
    const chunks = [];
    for await (const chunk of command.input.Body) chunks.push(chunk);
    assert.deepEqual(Buffer.concat(chunks),await readFile(join(root,item.src)));
    attempts++;
    throw Object.assign(Error('upload'),{$metadata:{httpStatusCode:attempts === 1 ? 503 : 403}});
  }};
  await assert.rejects(upload(root,catalog,{client,bucket:'test'}),/upload/);
  assert.equal(attempts,2);
});

test('cambiar bytes en una ruta conocida bloquea el plan y la aceptación del inventario',async()=>{
  const {root,report}=await fixture();
  const next=structuredClone(report);
  next.originals[0].id='1'.repeat(64);
  const preview=await plan(root,report,next);
  assert.equal(preview.totals.changed,1);
  assert.equal(preview.blocked,true);
  await assert.rejects(guardInventory(root,report,next), {code:'SOURCE_CHANGE_BLOCKED'});
});
