import { S3Client, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { json, save } from './files.mjs';
import { verifyObject } from './derive.mjs';

export function approved(prepared, decisions, report) {
  if (!Array.isArray(decisions) || !decisions.length || decisions.length > 5000)
    throw Error('Se requieren aprobaciones explícitas');
  const ids = new Set();
  const replaced = new Set();
  const items = decisions.map(({ id, title, src, thumb, replaces }) => {
    const item = prepared.items.find(i => i.id === id);
    const original = report.originals.find(f => f.id === id && !f.skip && !f.duplicate);
    if (!original || !item || ids.has(id) || item.src !== src || item.thumb !== thumb ||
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
  return { version: 1, items };
}

function r2() {
  const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey, R2_BUCKET: bucket } = process.env;
  if (!/^[a-f0-9]{32}$/.test(account ?? '') || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket ?? '') || !accessKeyId || !secretAccessKey)
    throw Error('Configuración de R2 incompleta');
  const client = new S3Client({ region: 'auto', endpoint: 'https://' + account + '.r2.cloudflarestorage.com',
    forcePathStyle: true, credentials: { accessKeyId, secretAccessKey }, maxAttempts: 3,
    requestChecksumCalculation: 'WHEN_REQUIRED' });
  return { client, bucket };
}

async function head(client, Bucket, Key) {
  try { return await client.send(new HeadObjectCommand({ Bucket, Key })); }
  catch (error) {
    if (error.$metadata?.httpStatusCode !== 404) throw error;
  }
}

// An incomplete batch can only leave immutable, approved objects behind.
export async function upload(root, catalog, { client, bucket: Bucket }) {
  const Key = 'catalog.json';
  const previous = await head(client, Bucket, Key);
  const keys = new Set(catalog.items.flatMap(i => [i.src, i.thumb]));
  let uploaded = 0;
  for (const key of keys) {
    const path = join(root, key);
    const size = (await stat(path)).size;
    const digest = key.slice(8, 72);
    let known = await head(client, Bucket, key);
    if (!known) {
      await client.send(new PutObjectCommand({
        Bucket, Key: key, IfNoneMatch: '*', ContentLength: size, Body: createReadStream(path),
        ContentType: key.endsWith('.mp4') ? 'video/mp4' : 'image/webp',
        Metadata: { sha256: digest }, CacheControl: 'public,max-age=31536000,immutable',
      }));
      uploaded++;
      known = await head(client, Bucket, key);
    }
    if (known?.ContentLength !== size || known.Metadata?.sha256 !== digest)
      throw Error('No se ha podido validar el objeto remoto');
  }
  const Body = JSON.stringify(catalog);
  const sha256 = createHash('sha256').update(Body).digest('hex');
  if (previous?.Metadata?.sha256 !== sha256) {
    if (previous && !previous.ETag) throw Error('Falta ETag para actualizar');
    await save(join(root,'reports', randomUUID() + '-catalog.json'), catalog);
    await client.send(new PutObjectCommand({ Bucket, Key, Body, Metadata: { sha256 },
      ContentType: 'application/json', CacheControl: 'public,max-age=60,must-revalidate',
      ...(previous ? { IfMatch: previous.ETag } : { IfNoneMatch: '*' }) }));
  }
  return { uploaded, changed: previous?.Metadata?.sha256 !== sha256 };
}

export async function publish(root, report, confirmed) {
  const catalog = approved(await json(join(root, 'prepared.json')), await json(join(root, 'approved.json'), []), report);
  for (const item of catalog.items) {
    await verifyObject(root, item.src);
    await verifyObject(root, item.thumb);
  }
  await save(join(root, 'catalog.json'), catalog);
  if (!confirmed) return { dryRun: true, approved: catalog.items.length };
  return upload(root, catalog, r2());
}
