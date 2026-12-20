import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createHash, randomUUID } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { r2, readCatalog, validateCatalog } from './r2.mjs';
import { json, save, retry } from './files.mjs';
import { verifyObject } from './derive.mjs';

export function approved(prepared, decisions, report) {
  if (!Array.isArray(decisions) || !decisions.length || decisions.length > 5000)
    throw Error('Se requieren aprobaciones explícitas');
  const ids = new Set();
  const replaced = new Set();
  const items = decisions.map(({ id, title, src, thumb, replaces }) => {
    const item = prepared.items.find(i => i.id === id);
    const original = report.originals.find(f => f.id === id && !f.skip && !f.duplicate);
    if (!original || !item || !/^[a-f0-9]{64}$/.test(id) || ids.has(id) ||
        item.type !== original.type || item.orientation !== original.orientation || item.src !== src || item.thumb !== thumb ||
        !/^objects\/[a-f0-9]{64}\.webp$/.test(thumb) ||
        !/^objects\/[a-f0-9]{64}\.(webp|mp4)$/.test(src) ||
        !src.endsWith(original.type === 'video' ? '.mp4' : '.webp') ||
        typeof title !== 'string' || !title.trim() || title.length > 256)
      throw Error('Aprobación inválida o caducada');
    if (replaces !== undefined) {
      if (!report.published.some(p => p.section === original.section &&
          '/galeria/' + p.path.split('/').map(encodeURIComponent).join('/') === replaces) ||
          replaced.has(replaces)) throw Error('Sustitución inválida');
      replaced.add(replaces);
    }
    ids.add(id);
    return { id: src.slice(8, 72), title: title.trim(), type: original.type, orientation: original.orientation,
      width: item.width, height: item.height, src, thumb, replaces };
  });
  if (new Set(items.map(i => i.id)).size !== items.length) throw Error('Derivados duplicados');
  const catalog = { version: 1, items };
  validateCatalog(catalog);
  return catalog;
}

async function head(client, Bucket, Key) {
  try { return await client.send(new HeadObjectCommand({ Bucket, Key })); }
  catch (error) {
    if (error.$metadata?.httpStatusCode !== 404) throw error;
  }
}

async function checkRemoteBytes(client, Bucket, Key, digest) {
  const remote = await client.send(new GetObjectCommand({ Bucket, Key }));
  const computed = createHash('sha256');
  for await (const chunk of remote.Body) computed.update(chunk);
  if (computed.digest('hex') !== digest) throw Error('Objeto remoto dañado');
}

const transient = error => [408,429,500,502,503,504].includes(error.$metadata?.httpStatusCode) ||
  ['ECONNRESET','ETIMEDOUT','EAI_AGAIN','EPIPE'].includes(error.code) || error.name === 'TimeoutError';

// Tras perder una respuesta, consultar HEAD antes de abrir un nuevo flujo.
async function ensureObject(root, connection, key) {
  const { client, bucket: Bucket } = connection;
  const path = join(root, key);
  const size = (await lstat(path)).size;
  const digest = key.slice(8, 72);
  let attempted = false;
  await retry(async () => {
    let known = await head(client, Bucket, key);
    if (!known) {
      attempted = true;
      const body = createReadStream(path, { flags: constants.O_RDONLY | constants.O_NOFOLLOW });
      try {
        await client.send(new PutObjectCommand({
          Bucket, Key: key, IfNoneMatch: '*', ContentLength: size, Body: body,
          ContentType: key.endsWith('.mp4') ? 'video/mp4' : 'image/webp',
          Metadata: { sha256: digest }, CacheControl: 'public,max-age=31536000,immutable',
        }));
      } finally { body.destroy(); }
      known = await head(client, Bucket, key);
    }
    if (known?.ContentLength !== size || known.Metadata?.sha256 !== digest)
      throw Error('No se ha podido validar el objeto remoto');
    // Also verify existing objects after an interrupted batch.
    await checkRemoteBytes(client, Bucket, key, digest);
  }, 3, transient);
  return attempted;
}

function requireContinuity(previous, catalog) {
  const next = new Map(catalog.items.map(item => [item.id, item]));
  for (const old of previous.items) {
    const item = next.get(old.id);
    if (!item || item.replaces !== old.replaces || item.src !== old.src || item.type !== old.type ||
        item.orientation !== old.orientation) throw Error('Retirada o reasignación bloqueada');
  }
}

export async function upload(root, catalog, connection) {
  validateCatalog(catalog);
  const { client, bucket: Bucket } = connection;
  if (!catalog.items.length) throw Error('Catálogo vacío');
  const Body = JSON.stringify(catalog);
  if (Buffer.byteLength(Body) > 8 * 1024 * 1024) throw Error('Catálogo demasiado grande');
  const sha256 = createHash('sha256').update(Body).digest('hex');
  const checkpoint = join(root, 'reports', 'last-verified.json');
  const last = await json(checkpoint, null);
  const previous = await readCatalog(connection);
  if (last) {
    validateCatalog(last);
    if (!previous) throw Error('Falta el catálogo remoto verificado anteriormente');
    requireContinuity(last, previous.catalog);
  }
  if (previous) requireContinuity(previous.catalog, catalog);
  const keys = new Set(catalog.items.flatMap(i => [i.src, i.thumb]));
  for (const key of keys) await verifyObject(root, key);
  let uploaded = 0;
  for (const key of keys) if (await ensureObject(root, connection, key)) uploaded++;
  const changed = previous?.sha256 !== sha256;
  if (changed) {
    if (previous) await save(join(root,'reports',randomUUID() + '-previous.json'), previous.catalog);
    await save(join(root,'reports', randomUUID() + '-candidate.json'), catalog);
    try {
      await client.send(new PutObjectCommand({ Bucket, Key: 'catalog.json', Body, Metadata: { sha256 },
        ContentType: 'application/json', CacheControl: 'public,max-age=60,must-revalidate',
        ...(previous ? { IfMatch: previous.etag } : { IfNoneMatch: '*' }) }));
    } catch (error) {
      // El SDK puede repetir una escritura ya aceptada y recibir 412. Nunca
      // cambiar el ETag ni sobrescribir a otro editor para resolver el conflicto.
      if (!transient(error) && error.$metadata?.httpStatusCode !== 412) throw error;
    }
  }
  if ((await readCatalog(connection))?.sha256 !== sha256)
    throw Object.assign(Error('Publicación sin confirmar'), { code:'CATALOG_CONFLICT' });
  if (changed || !last || JSON.stringify(last) !== Body) {
    await save(join(root,'reports',randomUUID() + '-verified.json'), catalog);
    await save(checkpoint, catalog);
  }
  return { uploaded, changed };
}

export async function publish(root, report, confirmed) {
  const catalog = approved(await json(join(root, 'prepared.json')), await json(join(root, 'approved.json'), []), report);
  const last = await json(join(root,'reports','last-verified.json'), null);
  if (last) {
    validateCatalog(last);
    requireContinuity(last, catalog);
  }
  for (const item of catalog.items) {
    await verifyObject(root, item.src);
    await verifyObject(root, item.thumb);
  }
  await save(join(root, 'catalog.json'), catalog);
  if (!confirmed) return { dryRun: true, approved: catalog.items.length };
  const connection = r2();
  try { return await upload(root, catalog, connection); }
  finally { connection.client.destroy(); }
}
