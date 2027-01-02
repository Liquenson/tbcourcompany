import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'workers/tbcourcompany-media/public');
const mode = process.argv[3] ?? '--production';
const maxFiles = 16_000;
const maxBytes = 24 * 1024 * 1024;
const forbidden = /\.(?:arw|raw|dng|nef|cr2|cr3|orf|raf|rw2|mov|wav|aiff|psd|xmp|pem|key|pfx|env)$/i;
const files = [];

async function sha256(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

if (!['--production', '--test'].includes(mode)) throw new Error('MODE_INVALID');
if (await realpath(root) !== root) throw new Error('ROOT_UNSAFE');

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const st = await lstat(path);
    if (st.isSymbolicLink()) throw new Error('SYMLINK_REJECTED');
    if (st.isDirectory()) await walk(path);
    else {
      if (!st.isFile()) throw new Error('SPECIAL_FILE_REJECTED');
      const key = relative(root, path).split(sep).join('/');
      if (forbidden.test(key) || key.split('/').some(part => part.startsWith('._') || part === '.DS_Store'))
        throw new Error('PRIVATE_ORIGINAL_REJECTED');
      if (st.size > maxBytes) throw new Error('FILE_OVER_24_MIB');
      if (/\.(?:mp4|m4v|mov|m3u8|ts)$/i.test(key) || key.startsWith('hls/'))
        throw new Error('VIDEO_DELIVERY_BLOCKED_ON_FREE');
      if (!/^(?:_headers|catalog\.json|probe\.txt|objects\/[a-f0-9]{64}\.webp)$/.test(key))
        throw new Error('UNEXPECTED_ASSET_PATH');
      const object = key.match(/^objects\/([a-f0-9]{64})\.webp$/);
      if (object && await sha256(path) !== object[1]) throw new Error('OBJECT_DIGEST_MISMATCH');
      if (key === 'probe.txt' && mode !== '--test') throw new Error('TEST_ASSET_IN_PRODUCTION');
      files.push({ key, bytes: st.size });
    }
  }
}

await walk(root);
if (files.length > maxFiles) throw new Error('FILE_COUNT_LIMIT');
if (mode === '--test' && !files.some(x => x.key === 'probe.txt')) throw new Error('TEST_ASSET_MISSING');
if (mode === '--production' && files.some(x => x.key !== '_headers') && !files.some(x => x.key === 'catalog.json'))
  throw new Error('CATALOG_REQUIRED');

const catalog = files.find(x => x.key === 'catalog.json');
if (catalog) {
  const data = JSON.parse(await readFile(join(root, 'catalog.json'), 'utf8'));
  if (!data || !Array.isArray(data.items)) throw new Error('CATALOG_INVALID');
  const keys = new Set(files.map(x => x.key));
  for (const item of data.items) {
    for (const field of ['src', 'thumb']) {
      const url = new URL(item[field], 'https://media.tbcourcompany.com/');
      if (url.origin !== 'https://media.tbcourcompany.com' || !keys.has(url.pathname.slice(1)))
        throw new Error('CATALOG_REFERENCE_MISSING');
    }
  }
}

files.sort((a, b) => a.key.localeCompare(b.key));
const manifest = files.map(x => `${createHash('sha256').update(x.key).digest('hex')} ${x.bytes} ${x.key}`).join('\n');
console.log(JSON.stringify({ status: 'ok', mode, files: files.length, bytes: files.reduce((n, x) => n + x.bytes, 0), internalMaxFileBytes: maxBytes, pathManifestSha256: createHash('sha256').update(manifest).digest('hex') }));
