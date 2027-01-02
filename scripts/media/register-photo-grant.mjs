import { constants } from 'node:fs';
import { open, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { hash, json, save, source, state } from './files.mjs';
import { grantPhotoBatch } from './worker-stage-photos.mjs';

process.umask(0o077);
const target = join(state, 'photo-publication-grant.json');
const inventoryPath = join(state, 'inventory.json');
const inventory = await json(inventoryPath);
if (inventory.sourceRoot !== source) throw Error('INVENTORY_SOURCE_MISMATCH');
const grant = grantPhotoBatch(inventory, await hash(inventoryPath),
  'El propietario autoriza la publicación web de todas las fotografías válidas del inventario actual del directorio oficial. Esta declaración no autoriza vídeo ni licencias comerciales.');
try {
  const current = await lstat(target);
  if (!current.isFile() || current.isSymbolicLink() || current.nlink !== 1 ||
      current.uid !== process.getuid() || (current.mode & 0o077)) throw Error('GRANT_FILE_UNSAFE');
  const file = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const old = JSON.parse(await file.readFile('utf8'));
    if (old.declarationId === grant.declarationId && old.inventorySha256 === grant.inventorySha256) {
      console.log(JSON.stringify({ status: 'already-registered', photos: grant.photos.length }));
      process.exit(0);
    }
    await save(join(state, 'reports', `previous-photo-grant-${Date.now()}.json`), old);
  } finally { await file.close(); }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
await save(target, grant);
console.log(JSON.stringify({ status: 'registered-private-owner-declaration', photos: grant.photos.length,
  commercialLicensing: false, permissions: 'website-only' }));
