import { createHash, randomUUID } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { lstat, mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const project = fileURLToPath(new URL('../../', import.meta.url));
export const state = join(project, '.tbc-media');
const sourceConfig = join(state, 'plug/config.json');
function configuredSource() {
  try {
    const info = lstatSync(sourceConfig);
    if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o077))
      throw Error('La configuración privada de medios no tiene permisos seguros');
    const value = JSON.parse(readFileSync(sourceConfig, 'utf8')).source;
    if (typeof value !== 'string' || !isAbsolute(value) || realpathSync(value) !== resolve(value))
      throw Error('La ruta privada de medios no es válida');
    return value;
  } catch (error) {
    if (error.code === 'ENOENT') return '/mnt/d/TBC_MEDIA';
    throw error;
  }
}
export const source = configuredSource();
export const gallery = join(project, 'public/galeria');

async function checkDirectory(path) {
  if (/^\/mnt\/d(\/|$)/i.test(path)) throw Error('Destino en D prohibido');
  if (await realpath(path) !== path) throw Error('Se rechazan enlaces en el destino');
}

export async function directory(path) {
  // Comprobar el padre antes de crear nada. Un mkdir recursivo seguiría sus enlaces.
  const target = resolve(path);
  await checkDirectory(dirname(target));
  if (/^\/mnt\/d(\/|$)/i.test(target)) throw Error('Destino en D prohibido');
  try { await mkdir(target, { mode: 0o700 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  await checkDirectory(target);
  if (!(await lstat(target)).isDirectory()) throw Error('Destino no válido');
}

export async function init(root = state) {
  await directory(root);
  for (const dir of ['objects', 'cache', 'work', 'reports']) await directory(join(root, dir));
}

export async function hash(file) {
  if (await realpath(file) !== resolve(file) || !(await lstat(file)).isFile())
    throw Error('Se esperaba un archivo normal');
  const h = createHash('sha256');
  const stream = createReadStream(file, { flags: constants.O_RDONLY | constants.O_NOFOLLOW });
  for await (const chunk of stream) h.update(chunk);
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
  await checkDirectory(resolve(dirname(file)));
  const temp = join(dirname(file), randomUUID() + '.tmp');
  await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  await rename(temp, file);
}

export async function retry(fn, attempts = 3, transient = () => true) {
  for (let n = 1; ; n++) {
    try { return await fn(); } catch (error) {
      if (n >= attempts || !transient(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, n * 500));
    }
  }
}
