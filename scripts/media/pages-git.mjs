import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { link, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { directory, hash, json, save } from './files.mjs';
import { check, checkMedia } from './pages-check.mjs';
import { authorize, branch, checksum, day, encode, origin } from './pages.mjs';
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

function history(cwd, git, bytes) {
  check(git('rev-parse','--is-shallow-repository') === 'false', 'INCOMPLETE_HISTORY');
  const objects = git('rev-list','--objects','--no-object-names','--all');
  const rows = execFileSync('git',['cat-file','--batch-check=%(objecttype) %(objectsize)'],{
    cwd, input:objects+'\n', encoding:'utf8', maxBuffer:32*1024*1024,
  });
  return checkHistory(rows.trim(), bytes);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cwd = process.cwd();
  const git = (...args) => exec(cwd, 'git', args);
  const bytes = history(cwd, git, 0);
  console.log({ bytes, historyLimit, remaining:historyLimit - bytes });
}

// El publicador solo puede añadir objetos aprobados y modificar el catálogo.
// Una incidencia local deja el material disponible para revisión, sin reset ni borrado.
export async function deliver(cwd, root, report, batch, queue, run = exec) {
  const git = (...args) => run(cwd, 'git', args);
  const dir = join(cwd,'public','media');
  const { grant, digest } = queue;
  const journal = join(root,'reports','pages-transaction.json');
  const previous = await json(journal,null);
  const readHead = () => git('rev-parse','HEAD');
  const remote = () => git('ls-remote','--exit-code','origin',ref).split('\t')[0];
  const guard = async () => {
    check(queue.status === 'ready' && Date.now() >= queue.ready && batch.digest === digest, 'BATCH_NOT_READY');
    const current = await json(join(root, 'pages-release.json'));
    authorize(current, await hash(join(root,'approved.json')), Date.now());
    check(current.base === grant.base && current.approvedSha256 === digest, 'RELEASE_CHANGED');
    check(git('branch','--show-current') === branch && git('remote','get-url','--all','origin') === origin &&
      git('remote','get-url','--push','--all','origin') === origin, 'WRONG_REPOSITORY');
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
  const upstream = remote();
  check(upstream === grant.base || (retry && upstream === head), 'REMOTE_MOVED');
  let transaction = previous;
  if (retry && !transaction.commit) {
    transaction.commit = head;
    await save(journal, transaction);
  }
  if (!retry) {
    const last = Number(git('log','-1','--format=%ct','--fixed-strings','--grep='+title));
    if (last && Date.now() < last * 1000 + day) return { publication:'waiting' };
    history(cwd, git, batch.bytes + Buffer.byteLength(encode(batch.catalog)));
    check(encode(JSON.parse(git('show',head + ':' + catalogPath))) === encode(batch.previous), 'CATALOG_CHANGED');
    const prepared = await json(join(root,'prepared.json'));
    for (const item of batch.catalog.items) {
      if (!batch.additions.includes(item.src)) continue;
      const source = prepared.items.find(x => x.src === item.src && x.thumb === item.thumb);
      check(source, 'STALE_DERIVATIVE');
      await reviewItem(root, source, report.originals.find(f => f.id === source.id && !f.skip && !f.duplicate));
    }
    await guard();
    check(readHead() === head && clean(), 'DIRTY_WORKTREE');
    const local = await checkMedia(dir, resume ? new Set(batch.additions) : undefined);
    check(encode(local) === encode(batch.previous) || (resume && encode(local) === encode(batch.catalog)), 'CATALOG_CHANGED');
    transaction = { base:head, digest, tree, paths };
    if (!resume) await save(join(root,'reports','pages-before-' + head + '.json'), batch.previous);
    await save(journal, transaction);
    if (batch.additions.length) await directory(join(dir,'objects'));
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
    await guard();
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
    check(remote() === grant.base, 'REMOTE_MOVED');
    git('push','--no-follow-tags','origin',transaction.commit + ':' + ref);
  }
  check(remote() === transaction.commit,'PUSH_UNCONFIRMED');
  await save(join(root,'reports','pages-sent.json'), { ...transaction, at:Date.now() });
  return { publication:'sent', commit:transaction.commit };
}
