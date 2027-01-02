import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { copyFile, lstat, open, realpath, rename, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hash, json, project, save, source, state } from './files.mjs';

const destination = join(project, 'workers/tbcourcompany-media/public');
const grantPath = join(state, 'photo-publication-grant.json');
const maxBytes = 24 * 1024 * 1024;
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

function safeCategory(path) {
  return path.split('/').slice(0, -1).map(segment => segment.normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')).filter(Boolean).join('/') || 'fotografias';
}

function expectedPhotoRecords(inventory) {
  const categoriesBySha = new Map();
  for (const file of inventory.originals) {
    if (file.type !== 'photo' || file.skip || !hex(file.id)) continue;
    const categories = categoriesBySha.get(file.id) ?? new Set();
    categories.add(safeCategory(file.path));
    categoriesBySha.set(file.id, categories);
  }
  return [...categoriesBySha].map(([sha256, categories]) => ({
    sha256,
    categories: [...categories].sort(),
  })).sort((a, b) => a.sha256.localeCompare(b.sha256));
}

function validateGrant(grant, inventory, inventoryDigest) {
  if (grant?.schema !== 1 || grant.channel !== 'website' || grant.sourceRoot !== source ||
      grant.inventorySha256 !== inventoryDigest || grant.commercialLicensing !== false ||
      grant.externalEvidence !== null || typeof grant.declarationId !== 'string' ||
      !hex(grant.declarationId) || typeof grant.declaration !== 'string' ||
      grant.declarantUid !== process.getuid() || !Array.isArray(grant.photos) || grant.photos.length > 10000)
    throw Error('PHOTO_GRANT_INVALID');
  const expected = expectedPhotoRecords(inventory);
  const approved = [...grant.photos].sort((a, b) => String(a.sha256).localeCompare(String(b.sha256)));
  if (expected.length !== approved.length || expected.some((item, index) => {
    const allowed = approved[index];
    return !allowed || allowed.sha256 !== item.sha256 ||
      JSON.stringify(allowed.categories) !== JSON.stringify(item.categories);
  })) throw Error('PHOTO_GRANT_SCOPE_MISMATCH');
  const payload = JSON.stringify({ schema: 1, sourceRoot: source, inventorySha256: inventoryDigest,
    channel: 'website', photos: grant.photos, commercialLicensing: false,
    externalEvidence: null, declaration: grant.declaration });
  if (createHash('sha256').update(payload).digest('hex') !== grant.declarationId)
    throw Error('PHOTO_GRANT_DECLARATION_HASH');
  return expected;
}

export function mergePhotoCatalog(previous, photos, replacedPreviousIds = new Set(), excludedSourceShas = new Set()) {
  if (previous?.version !== 1 || !Array.isArray(previous.items) || previous.items.some(item => item.type !== 'photo'))
    throw Error('PHOTO_CATALOG_SCHEMA');
  if ([...replacedPreviousIds].some(id => !previous.items.some(item => item.id === id)))
    throw Error('PHOTO_REPLACEMENT_UNKNOWN');
  const merged = new Map(previous.items.filter(item => !replacedPreviousIds.has(item.id))
    .map(item => [item.id, { ...item }]));
  for (const item of photos) {
    if (excludedSourceShas.has(item.sourceSha256)) continue;
    if (!hex(item.id) || !hex(item.sourceSha256) || item.type !== 'photo' ||
        !['vertical', 'horizontal', 'square'].includes(item.orientation) ||
        !Number.isSafeInteger(item.width) || !Number.isSafeInteger(item.height) ||
        !Array.isArray(item.categories) || item.categories.length > 128 ||
        item.categories.some(category => typeof category !== 'string' || category.length > 180 ||
          !/^[a-z0-9]+(?:[/-][a-z0-9]+)*$/.test(category)) ||
        new Set(item.categories).size !== item.categories.length)
      throw Error('PHOTO_ITEM_INVALID');
    const publicItem = {
      id: item.id,
      type: 'photo',
      orientation: item.orientation,
      width: item.width,
      height: item.height,
      title: item.categories.includes('portadas-principales-web')
        ? `Portada principal ${String(item.sequence).padStart(2, '0')}`
        : `Fotografía ${item.orientation} ${String(item.sequence).padStart(2, '0')}`,
      src: item.src,
      thumb: item.thumb,
      categories: item.categories,
      ...(item.categories.includes('portadas-principales-web') ? { featured: true } : {}),
      ...(item.categories.includes('sobre-nosotros') ? { aboutOnly: true } : {}),
    };
    const old = merged.get(publicItem.id);
    if (old) {
      if (old.src !== publicItem.src || old.thumb !== publicItem.thumb || old.type !== 'photo')
        throw Error('PUBLIC_DERIVATIVE_COLLISION');
      publicItem.categories = [...new Set([...(old.categories ?? []), ...item.categories])].sort();
      if (old.featured) publicItem.featured = true;
      if (old.aboutOnly || publicItem.aboutOnly) publicItem.aboutOnly = true;
      if (old.title && old.title.startsWith('Portada principal')) publicItem.title = old.title;
    }
    merged.set(publicItem.id, publicItem);
  }
  const result = [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { version: 1, items: result };
}

export function grantPhotoBatch(inventory, inventorySha256, declaration, ownerUid = process.getuid()) {
  if (!hex(inventorySha256) || typeof declaration !== 'string' || declaration.length < 20 ||
      !Number.isSafeInteger(ownerUid)) throw Error('PHOTO_DECLARATION_INVALID');
  const photos = expectedPhotoRecords(inventory);
  if (!photos.length || photos.length > 10000) throw Error('PHOTO_SCOPE_EMPTY');
  const payload = JSON.stringify({ schema: 1, sourceRoot: source, inventorySha256,
    channel: 'website', photos, commercialLicensing: false, externalEvidence: null, declaration });
  return { schema: 1, sourceRoot: source, inventorySha256, channel: 'website',
    declaration, declarationId: createHash('sha256').update(payload).digest('hex'),
    declaredAt: new Date().toISOString(), declarantUid: ownerUid,
    commercialLicensing: false, externalEvidence: null, photos };
}

async function privateJson(path) {
  const file = resolve(path);
  const before = await lstat(file);
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 ||
      before.uid !== process.getuid() || (before.mode & 0o077) || await realpath(file) !== file)
    throw Error('PRIVATE_GRANT_FILE');
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const after = await fd.stat();
    if (before.ino !== after.ino || before.dev !== after.dev || before.size !== after.size)
      throw Error('PRIVATE_GRANT_CHANGED');
    return JSON.parse(await fd.readFile('utf8'));
  } finally { await fd.close(); }
}

async function checkedCopy(sourcePath, key) {
  if (!/^objects\/[a-f0-9]{64}\.webp$/.test(key)) throw Error('OBJECT_KEY_INVALID');
  const sourceFile = resolve(sourcePath, key);
  if (!sourceFile.startsWith(resolve(sourcePath) + sep) || await realpath(sourceFile) !== sourceFile)
    throw Error('PRIVATE_OBJECT_PATH');
  const sourceStat = await lstat(sourceFile);
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink() || sourceStat.size < 1 ||
      sourceStat.size > maxBytes || await hash(sourceFile) !== key.slice(8, 72))
    throw Error('PRIVATE_OBJECT_INVALID');
  const target = join(destination, key);
  const targetDir = join(destination, 'objects');
  if (await realpath(targetDir) !== targetDir) throw Error('WORKER_ASSET_PATH');
  try { await copyFile(sourceFile, target, constants.COPYFILE_EXCL); }
  catch (error) {
    if (error.code !== 'EEXIST' || await hash(target) !== key.slice(8, 72)) throw error;
  }
  const targetStat = await lstat(target);
  if (!targetStat.isFile() || targetStat.isSymbolicLink() || targetStat.size !== sourceStat.size ||
      await hash(target) !== key.slice(8, 72)) throw Error('WORKER_COPY_INVALID');
  return targetStat.size;
}

export async function stagePhotos() {
  if (await realpath(source) !== source || await realpath(destination) !== destination)
    throw Error('STAGE_ROOT_INVALID');
  const inventory = await json(join(state, 'inventory.json'));
  const inventoryDigest = await hash(join(state, 'inventory.json'));
  const grant = await privateJson(grantPath);
  const approved = validateGrant(grant, inventory, inventoryDigest);
  const prepared = await json(join(state, 'prepared.json'));
  const preparedBySha = new Map(prepared.items.filter(item => item.type === 'photo').map(item => [item.id, item]));
  if (preparedBySha.size !== approved.length || approved.some(item => !preparedBySha.has(item.sha256)))
    throw Error('PHOTO_PREPARATION_INCOMPLETE');
  const staged = [];
  const keys = new Set();
  const positionBySha = new Map();
  const coverPositionBySha = new Map();
  let coverPosition = 0;
  for (const file of inventory.originals) {
    if (file.type !== 'photo' || file.skip || positionBySha.has(file.id)) continue;
    positionBySha.set(file.id, positionBySha.size + 1);
    if (safeCategory(file.path) === 'portadas-principales-web') coverPositionBySha.set(file.id, ++coverPosition);
  }
  for (const entry of approved) {
    const item = preparedBySha.get(entry.sha256);
    if (item.watermarkProfile !== 'tbc-watermark-v2' ||
        JSON.stringify(item.categories) !== JSON.stringify(entry.categories) ||
        item.type !== 'photo' || item.id !== entry.sha256 ||
        item.orientation === 'square' && item.width !== item.height ||
        item.orientation === 'horizontal' && item.width <= item.height ||
        item.orientation === 'vertical' && item.height <= item.width)
      throw Error('PREPARED_PHOTO_INVALID');
    for (const key of [item.src, item.thumb]) keys.add(key);
    staged.push({ sourceSha256: entry.sha256, id: item.src.slice(8, 72), type: 'photo',
      orientation: item.orientation, width: item.width, height: item.height,
      src: item.src, thumb: item.thumb, categories: entry.categories,
      sequence: coverPositionBySha.get(entry.sha256) ?? positionBySha.get(entry.sha256) });
  }
  const previous = await json(join(destination, 'catalog.json'));
  const mapping = await privateJson(join(state, 'reports', 'public-catalog-similarity.json'));
  if (mapping.schema !== 1 || mapping.inventorySha256 !== inventoryDigest ||
      mapping.catalogSha256 !== await hash(join(project, 'public/media/catalog.json')) ||
      mapping.ambiguous !== false || !Array.isArray(mapping.pairs))
    throw Error('LEGACY_PUBLIC_MAPPING_STALE');
  const previousIds = new Set(previous.items.map(item => item.id));
  const mappedIds = new Set(mapping.pairs.map(pair => pair.previousId));
  const matchedSourceShas = new Set(mapping.pairs.map(pair => pair.sourceSha256));
  if (previousIds.size !== mappedIds.size || [...previousIds].some(id => !mappedIds.has(id)) ||
      matchedSourceShas.size !== mapping.pairs.length ||
      mapping.pairs.some(pair => !hex(pair.previousId) || !hex(pair.sourceSha256) || pair.distance !== 0 || !pair.similar))
    throw Error('LEGACY_PUBLIC_MAPPING_UNVERIFIED');
  await save(join(state, 'reports', `worker-catalog-before-photo-stage-${Date.now()}.json`), previous);
  for (const sha of matchedSourceShas) {
    const item = preparedBySha.get(sha);
    if (!item) throw Error('LEGACY_PUBLIC_SOURCE_MISSING');
    keys.delete(item.src);
    keys.delete(item.thumb);
  }
  for (const key of keys) await checkedCopy(state, key);
  const catalog = mergePhotoCatalog(previous, staged, mappedIds, matchedSourceShas);
  const temp = join(destination, `.catalog-${process.pid}.tmp`);
  await writeFile(temp, JSON.stringify(catalog, null, 2) + '\n', { flag: 'wx', mode: 0o644 });
  const fd = await open(temp, 'r+');
  try { await fd.chmod(0o644); await fd.sync(); } finally { await fd.close(); }
  await rename(temp, join(destination, 'catalog.json'));
  const result = { status: 'staged', validUniquePhotos: staged.length,
    catalogPhotos: catalog.items.length, uniqueObjects: keys.size,
    preservedAsExistingPagesPhotos: matchedSourceShas.size,
    catalogSha256: await hash(join(destination, 'catalog.json')) };
  await save(join(state, 'reports', `worker-photo-stage-${Date.now()}.json`), result);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await stagePhotos())); }
  catch (error) { console.error(error?.code ?? error?.message ?? 'PHOTO_STAGE_FAILED'); process.exitCode = 1; }
}
