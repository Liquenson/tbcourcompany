import { createHash } from 'node:crypto';
import { readFileSync, lstatSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { catalogLimit, parseCatalog } from './catalog.ts';

export type ArchiveEntry = {
  slug: string;
  title: string;
  type: 'photo' | 'video';
  orientation: 'vertical' | 'horizontal' | 'square';
  src: string;
  thumb: string;
  featured?: boolean;
  categories?: string[];
  aboutOnly?: boolean;
};

function safeFile(root: string, pathname: string, digest: string) {
  if (!/^\/media\/objects\/[a-f0-9]{64}\.(?:webp|mp4)$/.test(pathname))
    throw Error('Ruta multimedia no permitida');
  const file = resolve(root, pathname.slice(1));
  if (realpathSync(file) !== file || !lstatSync(file).isFile()) throw Error('Objeto multimedia no válido');
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (actual !== digest) throw Error('SHA-256 multimedia no coincide');
  return pathname;
}

/** Solo consume el catálogo explícito; nunca enumera public/galeria ni usa nombres heredados. */
export function getArchiveEntries(publicDir = 'node_modules/.cache/tbc-safe-public'): ArchiveEntry[] {
  const root = resolve(publicDir);
  if (realpathSync(root) !== root) throw Error('Raíz pública no válida');
  const media = resolve(root, 'media');
  const index = resolve(media, 'catalog.json');
  if (realpathSync(media) !== media || realpathSync(index) !== index || !lstatSync(index).isFile() || lstatSync(index).size > catalogLimit)
    throw Error('Catálogo estático no válido');
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(index)));
  const items = parseCatalog(data, new URL('https://tbcourcompany.com/media/catalog.json'));
  const entries = items.map((item): ArchiveEntry => {
    const sourcePath = new URL(item.src).pathname;
    const thumbPath = new URL(item.thumb).pathname;
    const sourceDigest = item.src.match(/\/objects\/([a-f0-9]{64})\./)?.[1];
    const thumbDigest = item.thumb.match(/\/objects\/([a-f0-9]{64})\.webp$/)?.[1];
    if (!sourceDigest || sourceDigest !== item.id || !thumbDigest) throw Error('Identidad del derivado no válida');
    const src = safeFile(root, sourcePath, sourceDigest);
    const thumb = safeFile(root, thumbPath, thumbDigest);
    return { slug:item.id, title:item.title, type:item.type, orientation:item.orientation, src, thumb,
      ...(item.featured ? { featured:true } : {}),
      ...(item.categories ? { categories:item.categories } : {}),
      ...(item.aboutOnly ? { aboutOnly:true } : {}) };
  });
  if (new Set(entries.map(entry => entry.slug)).size !== entries.length) throw Error('Hay fichas con la misma URL');
  return entries.sort((a, b) => {
    const groupOrder = (entry: ArchiveEntry) => (entry.type === 'photo' ? 0 : 2) + (entry.orientation === 'vertical' ? 0 : 1);
    return groupOrder(a) - groupOrder(b) || a.title.localeCompare(b.title, 'es', { numeric: true, sensitivity: 'base' });
  });
}
