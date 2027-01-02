import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, open, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { hash, json, init, save } from '../scripts/media/files.mjs';
import { groups, scan } from '../scripts/media/scan.mjs';
import { reconcile } from '../scripts/dam/inventory.mjs';
import { sync } from '../scripts/media/derive.mjs';
import { checkBuild, checkMedia, maxBytes } from '../scripts/media/pages-check.mjs';
import { authorize, checkQuota, branch, checksum, day, origin, projectBatch, schedule } from '../scripts/media/pages.mjs';
import { checkHistory, deliver, softwarePreflight } from '../scripts/media/pages-git.mjs';
import { getArchiveEntries } from '../src/lib/archive.ts';

const now = Date.now();
async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), 'tbc-batch-'));
  const root = join(cwd,'.tbc-media');
  const media = join(cwd,'public/media');
  const gallery = join(cwd,'public/galeria');
  const source = join(root,'source');
  await init(root);
  await mkdir(media,{recursive:true});
  await save(join(media,'catalog.json'), { version:1,items:[] });
  await writeFile(join(cwd,'public/_routes.json'), '{"version":1,"include":["/galeria","/galeria/*","/media/objects/*"],"exclude":[]}\n');
  for (const [a,b] of groups) {
    await mkdir(join(source,a), { recursive:true });
    await mkdir(join(gallery,b), { recursive:true });
  }
  await writeFile(join(cwd,'public/galeria/legacy.webp'),'synthetic legacy derivative');
  await writeFile(join(cwd,'.gitignore'),'.tbc-media/\n');
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-b',branch);
  git('config','user.name','Fixture');
  git('config','user.email','fixture@example.invalid');
  git('config','commit.gpgsign','false');
  git('remote','add','origin',origin);
  git('add','.gitignore','public/media/catalog.json','public/_routes.json','public/galeria/legacy.webp');
  git('commit','-m','base');
  const base = git('rev-parse','HEAD');
  for (const [name,color] of [['a','red'],['b','blue']]) {
    const input = join(source,groups[0][0],name+'.png');
    await sharp({create:{width:160,height:240,channels:3,background:color}}).png().toFile(input);
  }
  const report = await scan(source,gallery);
  await sync(source,root,report,()=>{});
  const prepared = await json(join(root,'prepared.json'));
  const decisions = prepared.items.map(({id,src,thumb},i) => ({id,src,thumb,title:'Alta '+i}));
  // The publisher requires independent DAM and editorial permissions in addition
  // to the approved derivative list. Only these generated test images get both.
  const assets = reconcile(report);
  assert.equal(assets.length,2);
  assert.ok(assets.every(a=>a.visibility==='private' && a.status==='pending-review' && !a.rights));
  await save(join(root,'dam-catalog.json'), assets.map(asset=>({
    ...asset, status:'approved', visibility:'public',
    rights:{
      sha256:asset.sha256, author:'Fixture', evidenceId:'test-'+asset.sha256, reviewer:'Fixture QA',
      decision:'approved', channels:['web'], commercial:true, audio:'not-applicable',
      imageRights:'cleared', thirdPartyAssets:'not-applicable', expiresAt:null,
    },
  })));
  const approval = join(root,'approved.json');
  const release = join(root,'pages-release.json');
  await save(approval,decisions);
  const grant = {channel:'github-pages-preview',branch,base,approvedSha256:await hash(approval),
    quota:{checkedAt:new Date(now).toISOString(),pagesBuilds:12,workersMinutes:100},
    expiresAt:new Date(now+3*day).toISOString()};
  return {cwd,root,media,source,git,report,approval,release,grant,decisions};
}

test('Pages exige derechos DAM por hash además de la selección aprobada',async()=>{
  const {root,media,report}=await fixture();
  const path=join(root,'dam-catalog.json');
  const [a,b]=await json(path);
  for(const rights of [null, {...a.rights,sha256:b.sha256},
    {...a.rights,decision:'revoked'}, {...a.rights,channels:['instagram']}]) {
    await save(path,[{...a,rights},b]);
    await assert.rejects(projectBatch(root,media,report), /DAM rights blocked/);
    assert.equal((await checkMedia(media)).items.length,0);
  }
  await save(path,[{...a,rights:{...a.rights,commercial:false}},b]);
  assert.equal((await projectBatch(root,media,report)).catalog.items.length,2);
});

test('la cola agrupa autorizaciones, se reinicia al cambiar el lote y aplica 24 horas', async () => {
  const { root,approval,release,grant,decisions } = await fixture();
  assert.equal((await schedule(root)).status,'private');
  for (const change of [{branch:'main'},{channel:'other'},{approvedSha256:'0'.repeat(64)},
    {expiresAt:new Date(now).toISOString()}]) {
    assert.throws(()=>authorize({...grant,...change},grant.approvedSha256,now),{code:'RELEASE_NOT_AUTHORIZED'});
  }
  await save(release,grant);
  assert.equal((await schedule(root,now)).status,'waiting');
  await save(approval,decisions.slice(0,1));
  await assert.rejects(schedule(root),{code:'RELEASE_NOT_AUTHORIZED'});
  await save(release,{...grant,approvedSha256:await hash(approval)});
  assert.equal((await schedule(root,now+1800000)).status,'waiting');
  assert.equal((await schedule(root,now+3600000)).status,'ready');
  await save(join(root,'reports','pages-sent.json'),{digest:grant.approvedSha256,base:grant.base,at:now});
  assert.equal((await schedule(root,now+day-1)).status,'waiting');
  assert.equal((await schedule(root,now+day)).status,'ready');
});

test('dos altas, un commit, reanudación tras fallo y ninguna publicación sin novedades',async () => {
  const f = await fixture();
  const {cwd,root,media,source,git,report,approval,release,grant,decisions} = f;
  const batch = await projectBatch(root,media,report);
  assert.equal(batch.changed,true);
  assert.equal((await checkMedia(media)).items.length,0);
  assert.equal(git('status','--porcelain'),'');
  await save(release,grant);
  await schedule(root,now-1900000);
  const queue = await schedule(root,now);
  let upstream=grant.base, builds=0, pushes=0;
  // Solo operaciones Git locales en un repositorio efímero. Red interceptada.
  const runner = (dir,command,args) => {
    assert.equal(dir,cwd);
    if(command==='npm'){ builds++; return ''; }
    assert.equal(command,'git');
    if(args[0]==='ls-remote') return upstream+'\trefs/heads/'+branch;
    if(args[0]==='push') {
      assert.deepEqual(args,['push','--no-follow-tags','origin',git('rev-parse','HEAD')+':refs/heads/'+branch]);
      pushes++;
      if(pushes===1) throw Error('interrupción');
      upstream=git('rev-parse','HEAD');
      return '';
    }
    return git(...args);
  };
  const send = candidate => deliver(cwd,root,report,candidate,queue,runner,source);
  await assert.rejects(send(batch),/interrupción/);
  assert.equal(git('rev-list','--count','HEAD'),'2');
  const retry=await projectBatch(root,media,report);
  assert.equal(retry.changed,false);
  assert.equal((await send(retry)).publication,'sent');
  assert.equal((await schedule(root)).status,'sent');
  assert.equal(builds,1);
  assert.equal(pushes,2);
  assert.equal(git('rev-list','--count','HEAD'),'2');
  assert.equal(git('status','--porcelain'),'');
  assert.equal(getArchiveEntries(join(cwd,'public')).length,2);
  const text=await readFile(join(media,'catalog.json'),'utf8');
  assert.ok(decisions.every(item=>!text.includes(item.id)));
  await save(approval,decisions.toReversed());
  const reordered=await projectBatch(root,media,report);
  assert.equal(reordered.changed,false);
  const next={...grant,base:upstream,approvedSha256:await hash(approval)};
  await save(release,next);
  assert.equal((await deliver(cwd,root,report,reordered,
    {...queue,digest:next.approvedSha256,grant:next},runner,source)).publication,'unchanged');
  assert.equal(pushes,2);
  assert.equal(builds,1);
  await save(approval,[decisions[0]]);
  await assert.rejects(projectBatch(root,media,report), /Retirada/);
});

test('no expone objetos con un destino inesperado, lote modificado o cambios ajenos', async()=>{
  const {cwd,root,media,source,git,report,approval,release,grant,decisions}=await fixture();
  await save(release,grant);
  const batch=await projectBatch(root,media,report);
  await schedule(root,now-1900000);
  const queue=await schedule(root,now);
  const run=(_,cmd,args)=>{
    assert.equal(cmd,'git');
    assert.ok(!['push','commit','add'].includes(args[0]));
    return args[0]==='ls-remote'?'0'.repeat(40):git(...args);
  };
  const send=()=>deliver(cwd,root,report,batch,queue,run,source);
  await assert.rejects(send(),{code:'REMOTE_MOVED'});
  git('remote','set-url','--push','origin','https://example.invalid/other.git');
  await assert.rejects(send(),{code:'WRONG_REPOSITORY'});
  git('remote','set-url','--push','origin',origin);
  await writeFile(join(cwd,'otra-edicion.txt'),'pendiente');
  await assert.rejects(send(),{code:'DIRTY_WORKTREE'});
  await save(approval,decisions.slice(1));
  await assert.rejects(send(),{code:'RELEASE_NOT_AUTHORIZED'});
  assert.equal((await checkMedia(media)).items.length,0);
  assert.equal(git('rev-parse','HEAD'),grant.base);
});

test('el control de salida bloquea objetos sueltos, corruptos, enlaces y exceso de cuota',async()=>{
  const {cwd,media}=await fixture();
  const root=join(cwd,'public');
  const clip=join(root,'clip.mp4');
  const handle=await open(clip,'wx');
  await handle.truncate(maxBytes+1);
  await handle.close();
  await assert.rejects(checkBuild(root),{code:'PAGES_ASSET_LIMIT'});
  assert.throws(()=>checkHistory('blob 899999999',2),{code:'GIT_HISTORY_LIMIT'});
  assert.throws(()=>checkHistory('missing',0),{code:'INCOMPLETE_HISTORY'});
  const dir=join(media,'objects');
  await mkdir(dir);
  const id=checksum('expected');
  const src='objects/'+id+'.webp';
  await writeFile(join(media,src),'wrong');
  await assert.rejects(checkMedia(media),{code:'UNLISTED_MEDIA'});
  await save(join(media,'catalog.json'), {version:1,items:[
    {id,src,thumb:src,title:'Foto',width:80,height:120,orientation:'vertical',type:'photo'}]});
  await assert.rejects(checkMedia(media),{code:'PAGES_DIGEST'});
  await symlink(media,join(cwd,'link'));
  await assert.rejects(checkMedia(join(cwd,'link')),{code:'MEDIA_PATH'});
});

test('retirar la autorización reinicia los 30 minutos incluso con la misma selección', async () => {
  const { root, release, grant } = await fixture();
  await save(release,grant);
  assert.equal((await schedule(root,now)).status,'waiting');
  await save(release,null);
  assert.equal((await schedule(root,now+1800000)).status,'private');
  await save(release,grant);
  assert.equal((await schedule(root,now+1800001)).status,'waiting');
});

test('se recupera de cortes en la copia, compilación, índice, commit y confirmación remota',async()=>{
  const {cwd,root,media,source,git,report,release,grant}=await fixture();
  await save(release,grant);
  await schedule(root,now-1900000);
  const queue=await schedule(root,now);
  let upstream=grant.base, pushes=0;
  let cut='build';
  const run=(_,cmd,args)=>{
    if(cmd==='npm') {
      if(cut==='build') throw Error('build');
      return '';
    }
    assert.equal(cmd,'git');
    if(args[0]==='ls-remote') return upstream+'\trefs/heads/'+branch;
    if(args[0]==='push') {
      pushes++;
      upstream=git('rev-parse','HEAD');
      throw Error('respuesta perdida');
    }
    const result=git(...args);
    if(args[0]===cut) throw Error(cut);
    return result;
  };
  const send=async()=>deliver(cwd,root,report,await projectBatch(root,media,report,queue),queue,run,source);
  const batch=await projectBatch(root,media,report,queue);
  const [key]=batch.additions;
  const paths=['public/media/catalog.json',...batch.additions.map(k=>'public/media/'+k)];
  const journal={base:grant.base,digest:batch.digest,tree:checksum(JSON.stringify(batch.catalog,null,2)+'\n'),paths};
  await save(join(root,'reports','pages-before-'+grant.base+'.json'),batch.previous);
  await save(join(root,'reports','pages-transaction.json'),journal);
  await mkdir(join(media,'objects'));
  await writeFile(join(media,key),await readFile(join(root,key)));
  await assert.rejects(checkMedia(media),{code:'UNLISTED_MEDIA'});
  await assert.rejects(send(),/build/);
  assert.equal(git('rev-parse','HEAD'),grant.base);
  cut='add';
  await assert.rejects(send(),/add/);
  cut='commit';
  await assert.rejects(send(),/commit/);
  cut='';
  await assert.rejects(send(),/respuesta perdida/);
  assert.equal((await send()).publication,'sent');
  assert.equal(pushes,1);
  assert.equal(git('rev-list','--count','HEAD'),'2');
  assert.equal(git('status','--porcelain'),'');
  assert.equal((await checkMedia(media)).items.length,2);
});

test('se rechazan decisiones contradictorias, ambigüedades y fechas inexistentes',async()=>{
  const {root,media,report,approval,decisions,grant}=await fixture();
  for (const extra of [{approved:false},{revoked:true},{expiresAt:'2000-01-01T00:00:00Z'}]) {
    await save(approval,[{...decisions[0],...extra}]);
    await assert.rejects(projectBatch(root,media,report), /Campos de aprobación/);
  }
  for (const expiresAt of ['2099','2099-02-31T12:00:00Z','2099-01-01T13:00:00'])
    assert.throws(()=>authorize({...grant,expiresAt},grant.approvedSha256,now),{code:'RELEASE_NOT_AUTHORIZED'});
  authorize({...grant,expiresAt:'2099-01-01T13:00:00Z'},grant.approvedSha256,now);
});

test('la reserva de compilación exige lecturas recientes del mismo mes y capacidad libre',()=>{
  const time=Date.parse('2026-03-01T00:10:00Z');
  const quota={checkedAt:'2026-03-01T00:00:00Z',pagesBuilds:499,workersMinutes:2980};
  checkQuota(quota,time);
  for (const bad of [undefined, {...quota,checkedAt:'2026-02-28T23:59:59Z'}, {...quota,checkedAt:'2026-03-01T00:11:00Z'}])
    assert.throws(()=>checkQuota(bad,time),{code:'STALE_QUOTA'});
  assert.throws(()=>checkQuota(quota,time+day),{code:'STALE_QUOTA'});
  for (const extra of [{pagesBuilds:500},{workersMinutes:2981},{pagesBuilds:-1},{workersMinutes:'0'}])
    assert.throws(()=>checkQuota({...quota,...extra},time),{code:'FREE_BUILD_LIMIT'});
});

test('el envío se detiene si se revoca el permiso durante la última consulta de Git',async()=>{
  const {cwd,root,media,source,git,report,release,grant}=await fixture();
  await save(release,grant);
  await schedule(root,now-1900000);
  const queue=await schedule(root,now);
  let queries=0;
  const run=(_,cmd,args)=>{
    if(cmd==='npm') return '';
    assert.equal(cmd,'git');
    assert.notEqual(args[0],'push');
    if(args[0]==='ls-remote'){
      if(++queries===2) writeFileSync(release,'null');
      return grant.base+'\trefs/heads/'+branch;
    }
    return git(...args);
  };
  const batch=await projectBatch(root,media,report);
  await assert.rejects(deliver(cwd,root,report,batch,queue,run,source),{code:'RELEASE_NOT_AUTHORIZED'});
  assert.equal(queries,2);
  assert.equal(await json(join(root,'reports','pages-sent.json'),null),null);
});

test('antes de enviar código se miden referencias y se rechazan medios en commits intermedios',async()=>{
  const {cwd,git,grant,media}=await fixture();
  const local=(...args)=>args[0]==='ls-remote'?grant.base+'\trefs/heads/main\n'+grant.base+'\trefs/heads/'+branch:git(...args);
  const before=softwarePreflight(cwd,local);
  await writeFile(join(cwd,'example.txt'),'Cambio de software');
  git('add','example.txt');
  git('commit','-m','código');
  assert.ok(softwarePreflight(cwd,local)>before);
  await save(join(media,'catalog.json'),{version:1,items:[],unexpected:true});
  git('add','public/media/catalog.json');
  git('commit','-m','cambio fuera del lote');
  await save(join(media,'catalog.json'),{version:1,items:[]});
  git('add','public/media/catalog.json');
  git('commit','-m','catálogo original');
  assert.throws(()=>softwarePreflight(cwd,local),{code:'MEDIA_IN_SOFTWARE_PUSH'});
});

test('el preflight admite un catálogo no vacío solo con su SHA de autorización exacto',async()=>{
  const {cwd,git,grant,media}=await fixture();
  const local=(...args)=>args[0]==='ls-remote'?grant.base+'\trefs/heads/main\n'+grant.base+'\trefs/heads/'+branch:git(...args);
  const bytes=Buffer.from('approved fixture');
  const id=checksum(bytes);
  await mkdir(join(media,'objects'));
  await writeFile(join(media,'objects',id+'.webp'),bytes);
  await save(join(media,'catalog.json'),{version:1,items:[{id,type:'photo',orientation:'vertical',width:2,height:4,
    title:'Fotografía vertical',src:'objects/'+id+'.webp',thumb:'objects/'+id+'.webp'}]});
  const body=await readFile(join(media,'catalog.json'));
  const digest=checksum(body);
  git('add','public/media/catalog.json','public/media/objects/'+id+'.webp');
  git('commit','-m','registered authorized catalog');
  await assert.rejects(async()=>softwarePreflight(cwd,local),{code:'MEDIA_IN_SOFTWARE_PUSH'});
  assert.doesNotThrow(()=>softwarePreflight(cwd,local,digest));
  assert.throws(()=>softwarePreflight(cwd,local,'b'.repeat(64)),{code:'MEDIA_IN_SOFTWARE_PUSH'});
});

test('el preflight autoriza el perfil solo por SHA exacto y en tbc-cms-dinamico',async()=>{
  const {cwd,git,grant}=await fixture();
  const profile=await readFile(new URL('../src/assets/cheo-smoke-profile.webp',import.meta.url));
  const profilePath=join(cwd,'src/assets/cheo-smoke-profile.webp');
  await mkdir(join(cwd,'src/assets'),{recursive:true});
  await writeFile(profilePath,profile);
  git('add','src/assets/cheo-smoke-profile.webp');
  git('commit','-m','authorized profile fixture');
  const local=(...args)=>{
    if(args[0]==='branch') return 'tbc-cms-dinamico';
    if(args[0]==='ls-remote') return grant.base+'\trefs/heads/main\n'+grant.base+'\trefs/heads/tbc-cms-dinamico';
    return git(...args);
  };
  assert.doesNotThrow(()=>softwarePreflight(cwd,local));
  await writeFile(profilePath,Buffer.concat([profile,Buffer.from([0])]));
  git('add','src/assets/cheo-smoke-profile.webp');
  git('commit','-m','alter profile fixture');
  assert.throws(()=>softwarePreflight(cwd,local),{code:'MEDIA_IN_SOFTWARE_PUSH'});
});

test('el nuevo candidato de infraestructura usa main como base y supera el preflight de software',async()=>{
  const {cwd,git,grant}=await fixture();
  const local=(...args)=>{
    if(args[0]==='branch') return 'tbc-free-media-infrastructure-2027';
    if(args[0]==='ls-remote') return grant.base+'\trefs/heads/main';
    return git(...args);
  };
  assert.doesNotThrow(()=>softwarePreflight(cwd,local));
});

test('el catálogo público de Pages bloquea vídeo en plan Free aunque los derivados estén aprobados',async()=>{
  const {media}=await fixture();
  await save(join(media,'catalog.json'),{version:1,items:[{id:'a'.repeat(64),type:'video',orientation:'horizontal',
    width:1920,height:1080,title:'Vídeo aprobado',src:'objects/'+ 'a'.repeat(64)+'.mp4',
    thumb:'objects/'+ 'b'.repeat(64)+'.webp'}]});
  await assert.rejects(checkMedia(media),{code:'VIDEO_DELIVERY_BLOCKED_ON_FREE'});
});

test('el preflight permite retirar copias heredadas sin permitir altas multimedia',async()=>{
  const {cwd,git,grant}=await fixture();
  git('rm','public/galeria/legacy.webp');
  git('commit','-m','retirar derivado heredado');
  const local=(...args)=>args[0]==='ls-remote'?grant.base+'\trefs/heads/main\n'+grant.base+'\trefs/heads/'+branch:git(...args);
  assert.doesNotThrow(()=>softwarePreflight(cwd,local));
});

test('los informes de publicación y de Windows no pueden llegar a Pages',async()=>{
  for (const name of ['pages-candidate.json','pages-transaction.json','blocked.json','windows-task-private.xml','review-private.json']) {
    const {cwd}=await fixture();
    await writeFile(join(cwd,'public',name),'{}');
    await assert.rejects(checkBuild(join(cwd,'public')),{code:'PRIVATE_ASSET'});
  }
});

test('el envío de código bloquea formatos de ingesta, informes privados y variables de producción',async()=>{
  for (const path of ['public/sample.avif','clip.WEBM','original.tiff','clip.m4v','public/review-dummy.json','.env.production']) {
    const {cwd,git,grant}=await fixture();
    const local=(...args)=>args[0]==='ls-remote'?grant.base+'\trefs/heads/main\n'+grant.base+'\trefs/heads/'+branch:git(...args);
    await writeFile(join(cwd,path),'fixture');
    git('add',path);
    git('commit','-m','archivo inesperado');
    assert.throws(()=>softwarePreflight(cwd,local),{code:'MEDIA_IN_SOFTWARE_PUSH'});
  }
});

test('la entrega revalida el SHA del original tras la compilación',async()=>{
  const {cwd,root,media,source,git,report,release,grant}=await fixture();
  await save(release,grant);
  await schedule(root,now-1900000);
  const queue=await schedule(root,now);
  const run=(_,cmd,args)=>{
    if(cmd==='npm') {
      writeFileSync(join(source,report.originals[0].path),'fixture modificada');
      return '';
    }
    assert.equal(cmd,'git');
    assert.notEqual(args[0],'push');
    if(args[0]==='ls-remote') return grant.base+'\trefs/heads/'+branch;
    return git(...args);
  };
  const batch=await projectBatch(root,media,report);
  await assert.rejects(deliver(cwd,root,report,batch,queue,run,source),{code:'SOURCE_DIGEST'});
});

test('sin saldo comprobado para el lote no se copia, compila ni envía',async()=>{
  const {cwd,root,media,source,git,report,release,grant}=await fixture();
  const run=(_,cmd,args)=>{
    assert.equal(cmd,'git');
    assert.ok(!['push','commit','add'].includes(args[0]));
    return args[0]==='ls-remote'?grant.base+'\trefs/heads/'+branch:git(...args);
  };
  for (const quota of [undefined,{...grant.quota,pagesBuilds:500}]) {
    // Keep the quota sample fresh for this assertion even if the suite crosses UTC month rollover.
    const measured=quota?{...quota,checkedAt:new Date().toISOString()}:quota;
    await save(release,{...grant,quota:measured});
    await schedule(root,now-1900000);
    const queue=await schedule(root,now);
    const batch=await projectBatch(root,media,report,queue);
    await assert.rejects(deliver(cwd,root,report,batch,queue,run,source),
      {code:quota?'FREE_BUILD_LIMIT':'STALE_QUOTA'});
    assert.equal(git('status','--porcelain'),'');
    assert.equal((await checkMedia(media)).items.length,0);
  }
});
