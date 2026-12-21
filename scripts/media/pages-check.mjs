import { createHash } from 'node:crypto';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseCatalog, catalogLimit } from '../../src/lib/catalog.ts';
import { hash, json } from './files.mjs';

import { pagesLimit as maxBytes } from './derive.mjs';
export { maxBytes };
export const maxFiles = 20_000;

export function check(value, code) {
  if (!value) throw Object.assign(Error(code), { code });
}

export function validateCatalog(catalog) {
  parseCatalog(catalog, new URL('https://tbcourcompany.com/media/catalog.json'));
  check(Buffer.byteLength(JSON.stringify(catalog, null, 2) + '\n') <= catalogLimit, 'CATALOG_SIZE');
}

export function keys(catalog) {
  return new Set(catalog.items.flatMap(item => [item.src, item.thumb]));
}

export async function checkMedia(dir, pending = new Set()) {
  check(await realpath(dir) === resolve(dir), 'MEDIA_PATH');
  const index = join(dir, 'catalog.json');
  check((await lstat(index)).size <= catalogLimit, 'CATALOG_SIZE');
  const catalog = await json(index);
  validateCatalog(catalog);
  const expected = keys(catalog);
  for (const entry of await readdir(dir, { withFileTypes:true })) {
    if (entry.name === 'catalog.json') continue;
    check(entry.name === 'objects' && entry.isDirectory(), 'UNLISTED_MEDIA');
    for (const name of await readdir(join(dir, entry.name))) {
      const key = 'objects/' + name;
      check(expected.delete(key) || pending.has(key), 'UNLISTED_MEDIA');
      const file = join(dir, key);
      const stat = await lstat(file);
      check(stat.isFile() && stat.size > 0 && stat.size <= maxBytes, 'PAGES_ASSET_LIMIT');
      check(await hash(file) === name.slice(0, 64), 'PAGES_DIGEST');
    }
  }
  check(!expected.size, 'MISSING_MEDIA');
  return catalog;
}

// La selección de partida se conserva incluso si cambia una ficha del catálogo.
export async function checkLegacy(dir) {
  const files = [];
  const digest = createHash('sha256');
  for (const entry of await readdir(dir, { recursive:true, withFileTypes:true })) {
    if (entry.isDirectory()) continue;
    check(entry.isFile(), 'LEGACY_CHANGED');
    files.push(relative(dir, join(entry.parentPath, entry.name)));
  }
  for (const file of files.sort()) digest.update(file + '\0' + await hash(join(dir,file)));
  check(files.length === 41 && digest.digest('hex') ===
    'a38f81ed54e93d4f2045095f7b664d922c8201abc8a339ebc360269f1b4ab739', 'LEGACY_CHANGED');
}

export async function checkBuild(root) {
  check(await realpath(root) === resolve(root), 'MEDIA_PATH');
  const result = { files:0, largest:0, bytes:0 };
  async function walk(path) {
    for (const entry of await readdir(path, { withFileTypes:true })) {
      const file = join(path, entry.name);
      if (entry.isDirectory()) {
        check(!['.tbc-media','.git'].includes(entry.name), 'PRIVATE_DIRECTORY');
        await walk(file);
      } else {
        const catalog = file === join(root,'media','catalog.json');
        check(entry.isFile() && (catalog || !/^(?:\.env(?:\.|$)|windows-task.*\.xml$|.*\.(?:json|pem|key|pfx|tmp|arw|log)$)/i.test(entry.name)), 'PRIVATE_ASSET');
        const { size } = await lstat(file);
        check(size <= maxBytes && ++result.files <= maxFiles, 'PAGES_ASSET_LIMIT');
        result.bytes += size;
        result.largest = Math.max(result.largest, size);
      }
    }
  }
  await walk(root);
  const catalog = await checkMedia(join(root, 'media'));
  return { ...result, additions:catalog.items.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? 'dist';
  const result = await checkBuild(root);
  await checkLegacy(join(root,'galeria'));
  console.log('Pages Free', root, result);
}
