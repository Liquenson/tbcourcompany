import { S3Client, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { parseCatalog } from '../../src/lib/catalog.ts';

export const required = ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];

// Fijar la cuenta incluso si Wrangler o el entorno apuntan a otra organización.
const accountFingerprint = '23dc9d20fbf67970d6962b3a71fa082f4f600118999e6f804643b92e0f04b1e0';

export function isTbcAccount(account) {
  return typeof account === 'string' && /^[a-f0-9]{32}$/.test(account) &&
    createHash('sha256').update(account).digest('hex') === accountFingerprint;
}

export function r2(env = process.env) {
  const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey,
    R2_BUCKET: bucket, R2_JURISDICTION: jurisdiction = 'global' } = env;
  if (!/^[a-f0-9]{32}$/.test(account ?? '') ||
      !['global','eu','us','fedramp'].includes(jurisdiction) || !accessKeyId?.trim() || !secretAccessKey?.trim())
    throw Error('Configuración de R2 incompleta');
  if (bucket !== 'tbc-media' || !isTbcAccount(account))
    throw Object.assign(Error('Destino R2 ajeno a TBC'), { code:'R2_TARGET_MISMATCH' });
  const zone = jurisdiction === 'global' ? '' : jurisdiction + '.';
  const client = new S3Client({ region: 'auto', endpoint: 'https://' + account + '.' + zone + 'r2.cloudflarestorage.com',
    forcePathStyle: true, credentials: { accessKeyId, secretAccessKey }, maxAttempts: 3,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    requestHandler: { connectionTimeout: 10000, requestTimeout: 120000, throwOnRequestTimeout:true } });
  return { client, bucket };
}

export function validateCatalog(value) {
  parseCatalog(value, new URL('https://catalog.invalid/catalog.json'));
}

// Only NoSuchKey is an empty catalog. Denied access, corruption and missing buckets fail closed.
export async function readCatalog({ client, bucket }) {
  let res;
  try {
    res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: 'catalog.json' }));
  } catch (error) {
    if (error.name === 'NoSuchKey' && error.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
  if (!res.ETag || res.ETag === '*' || !res.ContentLength || res.ContentLength > 8 * 1024 * 1024) {
    res.Body?.destroy?.();
    throw Error('Respuesta R2 inválida');
  }
  const bytes = await res.Body.transformToByteArray();
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== res.ContentLength || res.Metadata?.sha256 !== sha256)
    throw Error('Hash del catálogo remoto incorrecto');
  const catalog = JSON.parse(Buffer.from(bytes).toString('utf8'));
  validateCatalog(catalog);
  return { catalog, sha256, etag: res.ETag };
}

export async function probeBucket(connection) {
  const { client, bucket } = connection;
  await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: 'catalog.json', MaxKeys: 1 }));
  const current = await readCatalog(connection);
  return { listing: true, catalog: current ? 'verified' : 'absent', write: 'untested' };
}
