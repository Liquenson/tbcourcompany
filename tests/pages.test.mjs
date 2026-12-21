import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, open, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { hash, json, init, save } from '../scripts/media/files.mjs';
import { groups, scan } from '../scripts/media/scan.mjs';
import { sync } from '../scripts/media/derive.mjs';
import { checkBuild, checkMedia, maxBytes } from '../scripts/media/pages-check.mjs';
import { authorize, branch, checksum, day, origin, projectBatch, schedule } from '../scripts/media/pages.mjs';
import { checkHistory, deliver } from '../scripts/media/pages-git.mjs';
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
  for (const [a,b] of groups) {
    await mkdir(join(source,a), { recursive:true });
    await mkdir(join(gallery,b), { recursive:true });
  }
  await writeFile(join(cwd,'.gitignore'),'.tbc-media/\n');
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-b',branch);
  git('config','user.name','Fixture');
  git('config','user.email','fixture@example.invalid');
  git('config','commit.gpgsign','false');
  git('remote','add','origin',origin);
  git('add','.gitignore','public/media/catalog.json');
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
  const approval = join(root,'approved.json');
  const release = join(root,'pages-release.json');
  await save(approval,decisions);
  const grant = {channel:'github-pages-preview',branch,base,approvedSha256:await hash(approval),
    expiresAt:new Date(now+3*day).toISOString()};
  return {cwd,root,media,source,git,report,approval,release,grant,decisions};
}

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
  const {cwd,root,media,git,report,approval,release,grant,decisions} = f;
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
  const send = candidate => deliver(cwd,root,report,candidate,queue,runner);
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
  assert.equal((await checkBuild(join(cwd,'public'))).additions,2);
  assert.equal(getArchiveEntries(join(cwd,'public')).length,2);
  const text=await readFile(join(media,'catalog.json'),'utf8');
  assert.ok(decisions.every(item=>!text.includes(item.id)));
  await save(approval,decisions.toReversed());
  const reordered=await projectBatch(root,media,report);
  assert.equal(reordered.changed,false);
  const next={...grant,base:upstream,approvedSha256:await hash(approval)};
  await save(release,next);
  assert.equal((await deliver(cwd,root,report,reordered,
    {...queue,digest:next.approvedSha256,grant:next},runner)).publication,'unchanged');
  assert.equal(pushes,2);
  assert.equal(builds,1);
  await save(approval,[decisions[0]]);
  await assert.rejects(projectBatch(root,media,report), /Retirada/);
});

test('no expone objetos con un destino inesperado, lote modificado o cambios ajenos', async()=>{
  const {cwd,root,media,git,report,approval,release,grant,decisions}=await fixture();
  await save(release,grant);
  const batch=await projectBatch(root,media,report);
  await schedule(root,now-1900000);
  const queue=await schedule(root,now);
  const run=(_,cmd,args)=>{
    assert.equal(cmd,'git');
    assert.ok(!['push','commit','add'].includes(args[0]));
    return args[0]==='ls-remote'?'0'.repeat(40):git(...args);
  };
  const send=()=>deliver(cwd,root,report,batch,queue,run);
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
  const {cwd,root,media,git,report,release,grant}=await fixture();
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
  const send=async()=>deliver(cwd,root,report,await projectBatch(root,media,report,queue),queue,run);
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
