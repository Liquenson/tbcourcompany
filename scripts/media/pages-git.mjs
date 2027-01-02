import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { link, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { directory, hash, json, save, source } from './files.mjs';
import { check, checkBuild, checkLegacy, checkMedia, maxBytes, validateCatalog } from './pages-check.mjs';
import { authorize, branch, checkQuota, checksum, day, decisions, encode, origin } from './pages.mjs';
import { reviewItem } from './review.mjs';

const ref = 'refs/heads/' + branch;
const catalogPath = 'public/media/catalog.json';
const title = 'media(pages): actualizar selección autorizada';
const historyLimit = 900_000_000; // Presupuesto del estudio para blobs alcanzables, en bytes.
const exec = (cwd, command, args) => execFileSync(command, args, {
  cwd, encoding:'utf8', stdio:['ignore','pipe','pipe'], timeout:300_000,
  maxBuffer:32 * 1024 * 1024, env:{ ...process.env, GIT_TERMINAL_PROMPT:'0', ASTRO_TELEMETRY_DISABLED:'1' },
}).trim();

export function checkHistory(rows, bytes) {
  check(Number.isSafeInteger(bytes) && bytes >= 0, 'INCOMPLETE_HISTORY');
  let total = bytes;
  for (const row of rows.split('\n')) {
    const [type, size] = row.split(' ');
    check(['tree','blob','commit','tag'].includes(type) && /^\d+$/.test(size) && Number.isSafeInteger(Number(size)), 'INCOMPLETE_HISTORY');
    if (type === 'blob') total += Number(size);
  }
  check(total <= historyLimit, 'GIT_HISTORY_LIMIT');
  return total;
}

function sizes(cwd, objects) {
  return execFileSync('git',['--no-replace-objects','cat-file','--batch-check=%(objecttype) %(objectsize)'],{
    cwd, input:objects+'\n', encoding:'utf8', maxBuffer:32*1024*1024,
  }).trim();
}

export function history(cwd, git, bytes, tips = []) {
  check(git('rev-parse','--is-shallow-repository') === 'false', 'INCOMPLETE_HISTORY');
  const objects = git('--no-replace-objects','rev-list','--objects','--no-object-names','--all',...tips);
  return checkHistory(sizes(cwd,objects), bytes);
}

function repository(git, allowProfile=false) {
  const current=git('branch','--show-current');
  check(([branch,'tbc-plug-and-publish','tbc-empty-cms-release','tbc-cms-dinamico','tbc-free-media-infrastructure-2027'].includes(current) ||
    (allowProfile && current==='tbc-profile-about')) && git('remote','get-url','--all','origin') === origin &&
    git('remote','get-url','--push','--all','origin') === origin, 'WRONG_REPOSITORY');
  return current;
}

function remoteRefs(git, targetBranch=branch) {
  const rows = git('ls-remote','--refs','--heads','--tags','origin').split('\n').map(row=>row.split('\t'));
  const base = rows.find(([,name])=>name==='refs/heads/'+targetBranch)?.[0];
  check(base && rows.every(([id])=>/^[a-f0-9]{40}$/.test(id)), 'REMOTE_MOVED');
  return { base, tips:[...new Set(rows.map(([id])=>id))] };
}

// Un envío de código tampoco debe transportar medios en commits intermedios.
export function softwarePreflight(cwd, git, approvedCatalogDigest=process.env.TBC_PAGES_APPROVED_CATALOG_SHA256) {
  const currentBranch=repository(git,true);
  check(!git('status','--porcelain','--untracked-files=all'), 'DIRTY_WORKTREE');
  const releaseBase=['tbc-plug-and-publish','tbc-empty-cms-release','tbc-profile-about','tbc-free-media-infrastructure-2027'].includes(currentBranch)
    ? 'main' : currentBranch;
  const { base, tips } = remoteRefs(git,releaseBase);
  const bytes = history(cwd,git,0,tips);
  const range = base + '..HEAD';
  check(git('merge-base',base,'HEAD') === base, 'REMOTE_MOVED');
  const media = ['avif','gif','webp','jpg','jpeg','png','tif','tiff','arw','mp4','m4v','mov','webm','ogv'];
  const protectedWrites=git('log','--format=%H','--full-history','--diff-filter=ACMRT',range,
    '--','public/galeria','.tbc-media',
    ':(icase)public/*.json',':(icase).env',':(icase).env.*',':(icase)*/.env',':(icase)*/.env.*',
    ':(exclude).env.example',':(exclude)public/media/catalog.json',':(exclude)public/_routes.json').trim();
  const privateHistory=git('log','--format=%H','--full-history',range,'--','.tbc-media',
    ':(icase).env',':(icase).env.*',':(icase)*/.env',':(icase)*/.env.*',':(exclude).env.example').trim();
  check(!protectedWrites&&!privateHistory,'MEDIA_IN_SOFTWARE_PUSH');
  const safeJson=(path,validate)=>{
    const commits=git('log','--format=%H','--full-history',range,'--',path).split('\n').filter(Boolean);
    for(const commit of commits){
      try{
        const body=execFileSync('git',['show',commit+':'+path],{cwd,encoding:'buffer'});
        check(validate(JSON.parse(body.toString('utf8')),body),'MEDIA_IN_SOFTWARE_PUSH');
      }
      catch(error){if(error.code==='MEDIA_IN_SOFTWARE_PUSH')throw error;check(false,'MEDIA_IN_SOFTWARE_PUSH');}
    }
  };
  safeJson('public/media/catalog.json',(catalog,body)=>{
    try { validateCatalog(catalog); } catch { return false; }
    if (catalog.items.some(item=>item.type!=='photo')) return false;
    return catalog.items.length===0 ||
      (/^[a-f0-9]{64}$/.test(approvedCatalogDigest??'') && checksum(body)===approvedCatalogDigest);
  });
  const mediaPaths=git('diff','--name-only',base,'HEAD').split('\n').filter(path=>path.startsWith('public/media/'));
  if(mediaPaths.length){
    const catalog=JSON.parse(git('show','HEAD:public/media/catalog.json'));
    const expected=new Set(catalog.items.flatMap(item=>['public/media/'+item.src,'public/media/'+item.thumb]));
    const previousCatalog=JSON.parse(git('show',base+':public/media/catalog.json'));
    const previouslyPublished=new Set(previousCatalog.items.flatMap(item=>['public/media/'+item.src,'public/media/'+item.thumb]));
    const statuses=git('diff','--name-status','--no-renames',base,'HEAD').split('\n').filter(Boolean)
      .map(line=>line.split('\t')).filter(([,path])=>path?.startsWith('public/media/'));
    const safeRetirements=new Set(statuses.filter(([status,path])=>status==='D'&&previouslyPublished.has(path)&&!expected.has(path)).map(([,path])=>path));
    check(mediaPaths.every(path=>path==='public/media/catalog.json'||expected.has(path)||safeRetirements.has(path)),
      'MEDIA_IN_SOFTWARE_PUSH');
    const objectPaths=mediaPaths.filter(path=>path.startsWith('public/media/objects/'));
    if(objectPaths.length){
      const commits=git('log','--format=%H','--full-history','--diff-filter=ACMRT',range,'--','public/media/objects')
        .split('\n').filter(Boolean);
      check(commits.length===1 || (commits.length===0 && objectPaths.every(path=>safeRetirements.has(path))),
        'MEDIA_IN_SOFTWARE_PUSH');
    }
  }
  const writtenMedia=git('log','--format=','--name-only','-z','--full-history','--diff-filter=ACMRT',range,
    '--',...media.map(ext=>':(icase)*.'+ext)).split('\0').filter(Boolean);
  const currentCatalog=JSON.parse(git('show','HEAD:public/media/catalog.json'));
  const publicObjects=new Set(currentCatalog.items.flatMap(item=>['public/media/'+item.src,'public/media/'+item.thumb]));
  const approvedProfile = 'src/assets/cheo-smoke-profile.webp';
   const approvedProfileDigest = 'b918f7338eb7d6bc3be53c05199a6510b6d6671832da56e2f8238c103cbedce1';
   check(writtenMedia.every(path => {
     if (publicObjects.has(path)) return true;
     if (!['tbc-profile-about','tbc-cms-dinamico'].includes(currentBranch) || path !== approvedProfile) return false;
     const commits = git('log','--format=%H','--full-history',
       '--diff-filter=ACMRT',range,'--',path).split('\n').filter(Boolean);
     return commits.length > 0 && commits.every(commit =>
       checksum(execFileSync('git',['show',commit+':'+path],{cwd})) === approvedProfileDigest);
   }),'MEDIA_IN_SOFTWARE_PUSH');
  safeJson('public/_routes.json',routes=>routes.version===1&&Object.keys(routes).sort().join(',')==='exclude,include,version'&&Array.isArray(routes.include)&&
    routes.include.length===3&&routes.include.includes('/galeria')&&routes.include.includes('/galeria/*')&&
    routes.include.includes('/media/objects/*')&&
    Array.isArray(routes.exclude)&&routes.exclude.length===0);
  const delta = git('rev-list','--objects','--no-object-names',range);
  if (delta) {
    const rows = sizes(cwd,delta);
    checkHistory(rows,0);
    check(rows.split('\n').every(row=>!row.startsWith('blob ') || Number(row.slice(5)) <= maxBytes),
      'GIT_FILE_LIMIT');
  }
  return bytes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cwd = process.cwd();
  const git = (...args) => exec(cwd, 'git', args);
  check(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--prepush'), 'USAGE');
  const prepush = process.argv[2] === '--prepush';
  const bytes = prepush ? softwarePreflight(cwd,git) : history(cwd,git,0);
  if (prepush) {
    await checkBuild('dist');
    await checkLegacy('dist/galeria');
  }
  console.log({ bytes, historyLimit, remaining:historyLimit - bytes });
}

// El publicador solo puede añadir objetos aprobados y modificar el catálogo.
// Una incidencia local deja el material disponible para revisión, sin reset ni borrado.
export async function deliver(cwd, root, report, batch, queue, run = exec, originals = source) {
  const git = (...args) => run(cwd, 'git', args);
  const dir = join(cwd,'public','media');
  const { grant, digest } = queue;
  const journal = join(root,'reports','pages-transaction.json');
  const previous = await json(journal,null);
  const readHead = () => git('rev-parse','HEAD');
  const remote = () => remoteRefs(git).base;
  const guard = async () => {
    check(queue.status === 'ready' && Date.now() >= queue.ready && batch.digest === digest, 'BATCH_NOT_READY');
    const current = await json(join(root, 'pages-release.json'));
    authorize(current, await hash(join(root,'approved.json')), Date.now());
    check(current.base === grant.base && current.approvedSha256 === digest, 'RELEASE_CHANGED');
    repository(git);
    return current;
  };
  await guard();
  const head = readHead();
  const tree = checksum(encode(batch.catalog));
  const same = previous?.base === grant.base && previous.digest === digest && previous.tree === tree;
  const retry = same && head !== grant.base && (previous.commit === head ||
    (!previous.commit && previous.staged === git('rev-parse','HEAD^{tree}') &&
      git('show','-s','--format=%s','HEAD') === title));
  const resume = same && !previous.commit && head === grant.base;
  const sent = await json(join(root,'reports','pages-sent.json'),null);
  check(!previous || same || (sent?.commit && sent.commit === previous.commit), 'UNCONFIRMED_TRANSACTION');
  check(head === grant.base || retry, 'STALE_RELEASE');
  const paths = [catalogPath,...batch.additions.map(key => 'public/media/' + key)];
  const clean = () => {
    if (!resume) return !git('status','--porcelain','--untracked-files=all');
    const changes = [git('diff','--name-only'), git('diff','--cached','--name-only'),
      git('ls-files','--others','--exclude-standard')].flatMap(s => s.split('\n')).filter(Boolean);
    return encode(paths) === encode(previous.paths) && changes.every(path => paths.includes(path)) &&
      (!git('diff','--cached','--name-only') || !git('diff','--name-only'));
  };
  check(clean(), 'DIRTY_WORKTREE');
  if (!batch.changed && !retry) return { publication:'unchanged' };
  const { base:upstream, tips } = remoteRefs(git);
  check(upstream === grant.base || (retry && upstream === head), 'REMOTE_MOVED');
  if (upstream === grant.base) checkQuota(grant.quota,Date.now());
  let transaction = previous;
  if (retry && !transaction.commit) {
    transaction.commit = head;
    await save(journal, transaction);
  }
  if (!retry) {
    const last = Number(git('log','-1','--format=%ct','--fixed-strings','--grep='+title));
    if (last && Date.now() < last * 1000 + day) return { publication:'waiting' };
    history(cwd, git, batch.bytes + Buffer.byteLength(encode(batch.catalog)), tips);
    check(encode(JSON.parse(git('show',head + ':' + catalogPath))) === encode(batch.previous), 'CATALOG_CHANGED');
    const prepared = await json(join(root,'prepared.json'));
    for (const item of batch.catalog.items) {
      if (!batch.additions.includes(item.src)) continue;
      const source = prepared.items.find(x => x.src === item.src && x.thumb === item.thumb);
      check(source, 'STALE_DERIVATIVE');
      await reviewItem(root, source, report.originals.find(f => f.id === source.id &&
        (!f.skip || f.skip==='raw') && !f.duplicate));
    }
    checkQuota((await guard()).quota,Date.now());
    check(readHead() === head && clean(), 'DIRTY_WORKTREE');
    const local = await checkMedia(dir, resume ? new Set(batch.additions) : undefined);
    check(encode(local) === encode(batch.previous) || (resume && encode(local) === encode(batch.catalog)), 'CATALOG_CHANGED');
    transaction = { base:head, digest, tree, paths };
    if (!resume) await save(join(root,'reports','pages-before-' + head + '.json'), batch.previous);
    await save(journal, transaction);
    if (batch.additions.length) await directory(join(dir,'objects'));
    await directory(join(root,'work'));
    for (const key of batch.additions) {
      const target = join(dir,key);
      if (resume) {
        try {
          check(await hash(target) === key.slice(8,72), 'PAGES_DIGEST');
          continue;
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      const bytes = await readFile(join(root,key));
      check(checksum(bytes) === key.slice(8,72), 'PAGES_DIGEST');
      // Solo un archivo completo puede aparecer en public. link falla si el destino ya existe.
      const temp = join(root,'work', randomUUID() + '.tmp');
      await writeFile(temp, bytes, { flag:'wx', mode:0o644 });
      await link(temp, target);
    }
    if (encode(local) !== encode(batch.catalog)) {
      const temp = join(root,'work', randomUUID() + '.json');
      await save(temp, batch.catalog);
      check(encode(await json(join(dir,'catalog.json'))) === encode(local), 'CATALOG_CHANGED');
      await rename(temp, join(dir,'catalog.json'));
    }
    run(cwd,'npm',['run','build']);
    checkQuota((await guard()).quota,Date.now());
    check(readHead() === head && (resume ? clean() : !git('diff','--cached','--name-only')), 'DIRTY_INDEX');
    check(encode(await checkMedia(dir)) === encode(batch.catalog), 'CATALOG_CHANGED');
    git('add','--',...paths);
    git('diff','--cached','--check');
    const staged = git('diff','--cached','--name-only').split('\n');
    check(staged.length === paths.length && staged.every(path => paths.includes(path)), 'UNEXPECTED_PATH');
    for (const path of paths)
      check(git('rev-parse', ':' + path) === git('hash-object','--no-filters',path), 'STAGED_BYTES_CHANGED');
    transaction.staged = git('write-tree');
    await save(journal, transaction);
    await guard();
    git('commit','--only','-m',title,'--',...paths);
    transaction.commit = readHead();
    await save(journal, transaction);
  }
  await guard();
  check(readHead() === transaction.commit && git('show','-s','--format=%P','HEAD') === grant.base &&
    git('rev-parse','HEAD^{tree}') === transaction.staged &&
    !git('status','--porcelain','--untracked-files=all'), 'UNEXPECTED_COMMIT');
  const changed = git('diff','--name-only',grant.base,'HEAD').split('\n');
  check(changed.length === transaction.paths.length && changed.every(path => transaction.paths.includes(path) &&
    (path === catalogPath || /^public\/media\/objects\/[a-f0-9]{64}\.(webp|mp4)$/.test(path))), 'UNEXPECTED_PATH');
  check(checksum(encode(await checkMedia(dir))) === tree, 'CATALOG_CHANGED');
  if (upstream !== transaction.commit) {
    const approval = await decisions(root);
    check(approval.digest === digest, 'RELEASE_CHANGED');
    for (const { id } of approval.list) {
      const file = report.originals.find(f=>f.id === id && !f.skip && !f.duplicate);
      const path = resolve(originals,file.path);
      check(path.startsWith(originals + '/') && await hash(path) === id, 'SOURCE_DIGEST');
    }
    const latest = remoteRefs(git);
    check(latest.base === grant.base, 'REMOTE_MOVED');
    history(cwd,git,0,latest.tips);
    check(readHead() === transaction.commit && !git('status','--porcelain','--untracked-files=all'), 'UNEXPECTED_COMMIT');
    checkQuota((await guard()).quota,Date.now());
    git('push','--no-follow-tags','origin',transaction.commit + ':' + ref);
  }
  check(remote() === transaction.commit,'PUSH_UNCONFIRMED');
  await save(join(root,'reports','pages-sent.json'), { ...transaction, at:Date.now() });
  return { publication:'sent', commit:transaction.commit };
}
