import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, extname, basename } from 'node:path';

export type ArchiveEntry = {
  slug: string;
  title: string;
  type: 'photo' | 'video';
  orientation: 'vertical' | 'horizontal';
  src: string;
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

export function getArchiveEntries(): ArchiveEntry[] {
  const root = resolve('public/galeria');
  const entries: ArchiveEntry[] = [];
  const seenContent = new Set<string>();

  function walk(directory: string, relative = '') {
    let children: string[] = [];
    try { children = readdirSync(directory).sort((a, b) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' })); } catch { return; }
    for (const name of children) {
      const absolute = resolve(directory, name);
      let isDirectory = false;
      try { isDirectory = statSync(absolute).isDirectory(); } catch { continue; }
      const child = relative ? relative + '/' + name : name;
      if (isDirectory) { walk(absolute, child); continue; }

      const extension = extname(name).toLowerCase();
      const type = imageExtensions.has(extension) ? 'photo' : videoExtensions.has(extension) ? 'video' : null;
      if (!type || name.startsWith('.')) continue;

      let fingerprint: string;
      try { fingerprint = createHash('sha256').update(readFileSync(absolute)).digest('hex'); } catch { continue; }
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
  return entries.sort((a, b) => {
    const groupOrder = (entry: ArchiveEntry) => (entry.type === 'photo' ? 0 : 2) + (entry.orientation === 'vertical' ? 0 : 1);
    return groupOrder(a) - groupOrder(b) || a.title.localeCompare(b.title, 'es', { numeric: true, sensitivity: 'base' });
  });
}
