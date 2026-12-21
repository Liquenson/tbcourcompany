import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readFile, lstat } from 'node:fs/promises';
import { approved, requireContinuity } from './approval.mjs';
import { hash, json, save } from './files.mjs';
import { check, checkMedia, keys, maxBytes, validateCatalog } from './pages-check.mjs';
import { verifyPrepared } from './derive.mjs';

export const branch = 'agentes-tbcweb';
export const origin = 'https://github.com/Liquenson/tbcourcompany.git';
export const day = 24 * 60 * 60 * 1000;
const settle = 30 * 60 * 1000;
export const checksum = bytes => createHash('sha256').update(bytes).digest('hex');
export const encode = catalog => JSON.stringify(catalog, null, 2) + '\n';

export async function decisions(root) {
  const file = join(root, 'approved.json');
  const digest = await hash(file);
  const bytes = await readFile(file);
  check(checksum(bytes) === digest, 'APPROVALS_CHANGED');
  return { digest, list:JSON.parse(bytes) };
}

// La autorización es independiente de las decisiones editoriales de cada pieza.
export function authorize(grant, digest, now) {
  check(grant?.channel === 'github-pages-preview' && grant.branch === branch &&
    typeof grant.base === 'string' && /^[a-f0-9]{40}$/.test(grant.base) && grant.approvedSha256 === digest &&
    Object.keys(grant).every(key=>['channel','branch','base','approvedSha256','expiresAt'].includes(key)) &&
    typeof grant.expiresAt === 'string' && Date.parse(grant.expiresAt) > now, 'RELEASE_NOT_AUTHORIZED');
}

export async function schedule(root, now = Date.now()) {
  const grant = await json(join(root, 'pages-release.json'), null);
  const queuePath = join(root, 'reports', 'pages-queue.json');
  let queue = await json(queuePath, null);
  if (!grant) {
    if (queue) await save(queuePath, null);
    return { status:'private' };
  }
  const last = await json(join(root, 'reports', 'pages-sent.json'), null);
  if (last && last.digest === grant.approvedSha256 && last.base === grant.base) return { status:'sent' };
  let digest;
  try {
    ({ digest } = await decisions(root));
    authorize(grant, digest, now);
  }
  catch (error) {
    if (queue) await save(queuePath, null);
    throw error;
  }
  if (queue?.digest !== digest || queue.base !== grant.base) {
    queue = { digest, base:grant.base, since:now };
    await save(queuePath, queue);
  }
  check(Number.isSafeInteger(queue.since) && (!last || Number.isSafeInteger(last.at)), 'INVALID_QUEUE');
  const ready = Math.max(queue.since + settle, (last?.at ?? 0) + day);
  return { status:now < ready ? 'waiting' : 'ready', ready, grant, digest };
}

export async function projectBatch(root, dir, report, queue) {
  const prepared = await json(join(root, 'prepared.json'));
  const { list, digest } = await decisions(root);
  const catalog = approved(prepared, list, report);
  const transaction = await json(join(root,'reports','pages-transaction.json'), null);
  const resume = queue?.status === 'ready' && transaction?.base === queue.grant.base &&
    transaction.digest === digest && !transaction.commit;
  const local = await checkMedia(dir, resume ? keys(catalog) : undefined);
  const previous = resume ? await json(join(root,'reports','pages-before-' + transaction.base + '.json')) : local;
  validateCatalog(previous);
  requireContinuity(previous, catalog);
  const old = new Map(previous.items.map(item => [item.id, item]));
  const legacy = new Set(report.published.map(item => item.id));
  const sources = new Set(report.originals.map(item => item.id));
  for (const [i, item] of catalog.items.entries()) {
    const original = report.originals.find(f => f.id === list[i].id && !f.skip && !f.duplicate);
    await verifyPrepared(root, prepared.items.find(p => p.id === original.id), original);
    check(!legacy.has(item.id), 'DUPLICATE_LEGACY');
    check(!sources.has(item.id) && !sources.has(item.thumb.slice(8,72)), 'ORIGINAL_NOT_ALLOWED');
    const before = old.get(item.id);
    check(!before || (before.thumb === item.thumb && before.width === item.width && before.height === item.height),
      'IMMUTABLE_ASSET');
  }
  // Cambiar el orden de approved.json no debe generar un commit.
  catalog.items.sort((a,b) => a.id.localeCompare(b.id));
  if (resume) check(transaction.tree === checksum(encode(catalog)) &&
    [encode(previous), encode(catalog)].includes(encode(local)), 'CATALOG_CHANGED');
  const already = keys(previous);
  const additions = [...keys(catalog)].filter(key => !already.has(key));
  let bytes = 0;
  for (const key of additions) {
    const { size } = await lstat(join(root,key));
    check(size > 0 && size <= maxBytes, 'PAGES_ASSET_LIMIT');
    bytes += size;
  }
  const changed = encode(previous) !== encode(catalog);
  const batch = { catalog, additions, bytes, digest, changed, previous };
  await save(join(root,'reports','pages-candidate.json'), batch);
  return batch;
}
