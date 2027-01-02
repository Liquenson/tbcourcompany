import { constants } from 'node:fs';
import { lstat, open, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash, json, project, save, state } from './files.mjs';

process.umask(0o077);
const inventoryPath = join(state, 'inventory.json');
const catalogPath = join(project, 'public/media/catalog.json');
const inventoryDigest = await hash(inventoryPath);
const catalogDigest = await hash(catalogPath);
const mapping = await json(join(state, 'reports/public-catalog-similarity.json'));
if (mapping.inventorySha256 !== inventoryDigest || mapping.catalogSha256 !== catalogDigest ||
    mapping.ambiguous !== false || !Array.isArray(mapping.pairs) || mapping.pairs.some(pair => pair.distance !== 0))
  throw Error('PUBLIC_MAPPING_STALE');
const prepared = await json(join(state, 'prepared.json'));
const bySha = new Map(prepared.items.filter(item => item.type === 'photo').map(item => [item.id, item]));
const catalog = await json(catalogPath);
const oldById = new Map(catalog.items.map(item => [item.id, item]));
for (const pair of mapping.pairs) {
  const old = oldById.get(pair.previousId);
  const current = bySha.get(pair.sourceSha256);
  if (!old || !current || JSON.stringify(current.categories) === '[]') throw Error('PUBLIC_PHOTO_MATCH_INVALID');
  old.categories = current.categories;
  if (current.categories.includes('portadas-principales-web')) old.featured = true;
  if (current.categories.includes('sobre-nosotros')) old.aboutOnly = true;
}
await save(join(state, 'reports', `catalog-before-category-migration-${Date.now()}.json`), catalog);
const next = { ...catalog, items: [...oldById.values()] };
const temp = catalogPath + `.tmp-${process.pid}`;
await writeFile(temp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx', mode: 0o644 });
const info = await lstat(temp);
if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw Error('PUBLIC_CATALOG_TEMP_UNSAFE');
const fd = await open(temp, constants.O_RDWR | constants.O_NOFOLLOW);
try { await fd.chmod(0o644); await fd.sync(); } finally { await fd.close(); }
await rename(temp, catalogPath);
console.log({ existingPublicPhotosCategorized: mapping.pairs.length,
  catalogSha256: await hash(catalogPath), publicCatalogItems: next.items.length });
