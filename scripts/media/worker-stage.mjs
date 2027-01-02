import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, open, readFile, realpath, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const project = resolve(new URL('../../', import.meta.url).pathname);
const source = join(project, 'public/media');
const destination = join(project, 'workers/tbcourcompany-media/public');
const probeText = 'TBC Our Company static asset verification. Synthetic, non-media test object.\n';
const maxBytes = 24 * 1024 * 1024;

async function digest(path) {
  const hash = createHash('sha256');
  for await (const chunk of (await import('node:fs')).createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

if (await realpath(source) !== source || await realpath(destination) !== destination)
  throw new Error('UNSAFE_STAGE_ROOT');
const catalogPath = join(source, 'catalog.json');
const catalogStat = await lstat(catalogPath);
if (!catalogStat.isFile() || catalogStat.isSymbolicLink()) throw new Error('CATALOG_NOT_REGULAR');
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
if (!Array.isArray(catalog.items) || catalog.items.some(item => item.type !== 'photo'))
  throw new Error('VIDEO_DELIVERY_BLOCKED_ON_FREE');

const currentCatalogPath = join(destination, 'catalog.json');
try {
  const currentStat = await lstat(currentCatalogPath);
  if (!currentStat.isFile() || currentStat.isSymbolicLink()) throw new Error('CURRENT_CATALOG_UNSAFE');
  const currentCatalog = JSON.parse(await readFile(currentCatalogPath, 'utf8'));
  const incoming = new Map(catalog.items.map(item => [item.id, item]));
  if (!Array.isArray(currentCatalog.items) || currentCatalog.items.some(item =>
      !incoming.has(item.id) || JSON.stringify(incoming.get(item.id)) !== JSON.stringify(item)))
    throw new Error('WORKER_CATALOG_REMOVAL_BLOCKED');
} catch (error) { if (error.code !== 'ENOENT') throw error; }

const references = new Set();
let bytes = 0;
for (const item of catalog.items) {
  for (const field of ['src', 'thumb']) {
    const key = item[field];
    if (typeof key !== 'string' || !/^objects\/[a-f0-9]{64}\.webp$/.test(key))
      throw new Error('OBJECT_KEY_INVALID');
    references.add(key);
  }
}

await mkdir(join(destination, 'objects'), { recursive: true, mode: 0o755 });
for (const key of references) {
  const from = join(source, key), to = join(destination, key);
  if (await realpath(from) !== from || await realpath(join(destination, 'objects')) !== join(destination, 'objects'))
    throw new Error('UNSAFE_OBJECT_PATH');
  let st;
  try { st = await lstat(from); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (st && (!st.isFile() || st.isSymbolicLink() || st.size < 1 || st.size > maxBytes ||
      await digest(from) !== key.slice(8, 72))) throw new Error('SOURCE_OBJECT_INVALID');
  try { if (st) await copyFile(from, to, constants.COPYFILE_EXCL); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  if (!st) {
    const existing = await lstat(to);
    if (!existing.isFile() || existing.isSymbolicLink() || existing.size < 1 || existing.size > maxBytes)
      throw new Error('WORKER_OBJECT_PRESERVATION_INVALID');
  }
  const copied = await lstat(to);
  if (!copied.isFile() || copied.isSymbolicLink() || copied.size !== st.size ||
      await digest(to) !== key.slice(8, 72)) throw new Error('COPIED_OBJECT_INVALID');
  bytes += st.size;
}

const probe = join(destination, 'probe.txt');
try {
  const st = await lstat(probe);
  if (!st.isFile() || st.isSymbolicLink() || await readFile(probe, 'utf8') !== probeText)
    throw new Error('UNEXPECTED_TEST_ASSET');
  await unlink(probe);
} catch (error) { if (error.code !== 'ENOENT') throw error; }
const out = join(destination, 'catalog.json');
const temp = out + '.tmp';
await writeFile(temp, JSON.stringify(catalog, null, 2) + '\n', { flag: 'wx', mode: 0o644 });
const handle = await open(temp, 'r+');
try { await handle.chmod(0o644); await handle.sync(); } finally { await handle.close(); }
await (await import('node:fs/promises')).rename(temp, out);
console.log(JSON.stringify({ status: 'ok', photos: catalog.items.length, uniqueObjects: references.size,
  bytes, sha256Catalog: await digest(out), source: 'current public photo catalog only' }));
