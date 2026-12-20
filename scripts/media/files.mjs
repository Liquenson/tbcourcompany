import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const project = fileURLToPath(new URL('../../', import.meta.url));
export const source = '/mnt/d/TBC_MEDIA';
export const state = join(project, '.tbc-media');
export const gallery = join(project, 'public/galeria');

export async function directory(path) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  if (await realpath(path) !== resolve(path)) throw Error('Se rechazan enlaces en el destino');
}

export async function init(root = state) {
  if (/^\/mnt\/d(\/|$)/i.test(resolve(root))) throw Error('Destino en D prohibido');
  await directory(root);
  for (const dir of ['objects', 'cache', 'work', 'reports']) await directory(join(root, dir));
}

export async function hash(file) {
  if (!(await lstat(file)).isFile()) throw Error('Se esperaba un archivo normal');
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}

export async function json(file, fallback) {
  try {
    if (!(await lstat(file)).isFile()) throw Error('Enlace rechazado');
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw e;
  }
}

export async function save(file, value) {
  const temp = join(dirname(file), randomUUID() + '.tmp');
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  await rename(temp, file);
}

export async function retry(fn, attempts = 3) {
  for (let n = 1; ; n++) {
    try { return await fn(); } catch (error) {
      if (n >= attempts) throw error;
      await new Promise(resolve => setTimeout(resolve, n * 500));
    }
  }
}
