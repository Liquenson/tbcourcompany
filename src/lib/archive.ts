import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, extname, basename } from 'node:path';
import { catalogLimit, parseCatalog } from './catalog.ts';

export type ArchiveEntry = {
  slug: string;
  title: string;
  type: 'photo' | 'video';
  orientation: 'vertical' | 'horizontal';
  src: string;
  thumb?: string;
  replaces?: string;
};

const imageExtensions = new Set(['.avif', '.gif', '.jpeg', '.jpg', '.png', '.webp']);
const videoExtensions = new Set(['.mp4', '.webm', '.ogv', '.mov']);

const editorialTitles: Record<string, string> = {
  'testrojonaranja2': 'Test rojo naranja 2',
  'slow50-4k': 'Slow 50 · 4K',
  'slow111': 'Slow 111',
  'tamronolas': 'Tamron · Olas',
  'set stu': 'Set Studio',
  'recomendable': 'Recomendable',
  'asadero': 'Asadero',
  'smokee': 'Smokee',
  'arty1': 'Arty 01',
  'din': 'Din',
  'relaxhouse': 'Relax House',
  'corto1': 'Corto 01',
  'negro': 'Negro',
  'suave': 'Suave',
  'car': 'Car',
  'skynieve': 'Sky Nieve',
  'sin títulosinefectos': 'Sin título, sin efectos'
};

function titleFrom(filename: string, extension: string) {
  const raw = basename(filename, extension).replace(/^_+/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return editorialTitles[raw.toLowerCase()] ?? raw;
}

export function slugify(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function getArchiveEntries(publicDir = 'public'): ArchiveEntry[] {
  const root = resolve(publicDir, 'galeria');
  const entries: ArchiveEntry[] = [];
  const seenContent = new Set<string>();

  function walk(directory: string, relative = '') {
    if (realpathSync(directory) !== directory) throw Error('Enlace en la galería');
    const children = readdirSync(directory).sort((a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' }));
    for (const name of children) {
      const absolute = resolve(directory, name);
      const info = lstatSync(absolute);
      const child = relative ? relative + '/' + name : name;
      if (info.isDirectory()) { walk(absolute, child); continue; }
      if (!info.isFile()) throw Error('Archivo especial en la galería');

      const extension = extname(name).toLowerCase();
      const type = imageExtensions.has(extension) ? 'photo' : videoExtensions.has(extension) ? 'video' : null;
      if (!type || name.startsWith('.')) continue;

      const fingerprint = createHash('sha256').update(readFileSync(absolute)).digest('hex');
      if (seenContent.has(fingerprint)) continue;
      seenContent.add(fingerprint);

      const orientation = child.toLowerCase().includes('/vertical/') ? 'vertical' : 'horizontal';
      entries.push({
        slug: slugify(child.replace(/\.[^.]+$/, '').replaceAll('/', '-')),
        title: titleFrom(name, extension),
        type,
        orientation,
        src: '/galeria/' + child.split('/').map(encodeURIComponent).join('/')
      });
    }
  }

  walk(root);
  const catalog = resolve(publicDir, 'media/catalog.json');
  if (realpathSync(catalog) !== catalog || !lstatSync(catalog).isFile() || lstatSync(catalog).size > catalogLimit)
    throw Error('Catálogo estático no válido');
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(catalog)));
  const additions = parseCatalog(data, new URL('https://tbcourcompany.com/media/catalog.json'));
  const legacy = new Map(entries.map(entry => [entry.src, entry]));
  for (const item of additions) {
    if (seenContent.has(item.id)) throw Error('Derivado duplicado en la galería heredada');
    const previous = item.replaces ? legacy.get(item.replaces) : undefined;
    if (item.replaces && (!previous || previous.type !== item.type || previous.orientation !== item.orientation))
      throw Error('Sustitución estática sin destino compatible');
    const src = new URL(item.src).pathname;
    const thumb = new URL(item.thumb).pathname;
    for (const path of [src, thumb]) {
      const file = resolve(publicDir, path.slice(1));
      if (realpathSync(file) !== file || !lstatSync(file).isFile()) throw Error('Objeto multimedia no válido');
    }
    const entry = {
      slug: previous?.slug ?? item.id, title: item.title, type: item.type, orientation: item.orientation,
      src, thumb, replaces: item.replaces,
    };
    if (previous) Object.assign(previous, entry);
    else entries.push(entry);
  }
  if (new Set(entries.map(entry => entry.slug)).size !== entries.length)
    throw Error('Hay fichas con la misma URL');
  return entries.sort((a, b) => {
    const groupOrder = (entry: ArchiveEntry) => (entry.type === 'photo' ? 0 : 2) + (entry.orientation === 'vertical' ? 0 : 1);
    return groupOrder(a) - groupOrder(b) || a.title.localeCompare(b.title, 'es', { numeric: true, sensitivity: 'base' });
  });
}
