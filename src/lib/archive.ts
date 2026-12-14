import { readdirSync, statSync } from 'node:fs';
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

export function slugify(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function getArchiveEntries(): ArchiveEntry[] {
  const root = resolve('public/galeria');
  const entries: ArchiveEntry[] = [];

  function walk(directory: string, relative = '') {
    let children: string[] = [];
    try { children = readdirSync(directory); } catch { return; }
    for (const name of children) {
      const absolute = resolve(directory, name);
      let isDirectory = false;
      try { isDirectory = statSync(absolute).isDirectory(); } catch { continue; }
      const child = relative ? relative + '/' + name : name;
      if (isDirectory) { walk(absolute, child); continue; }
      const extension = extname(name).toLowerCase();
      const type = imageExtensions.has(extension) ? 'photo' : videoExtensions.has(extension) ? 'video' : null;
      if (!type) continue;
      const orientation = child.toLowerCase().includes('/vertical/') ? 'vertical' : 'horizontal';
      const title = basename(name, extension).replace(/[_-]+/g, ' ').trim();
      entries.push({
        slug: slugify(child.replace(/\.[^.]+$/, '').replaceAll('/', '-')),
        title,
        type,
        orientation,
        src: '/galeria/' + child.split('/').map(encodeURIComponent).join('/')
      });
    }
  }

  walk(root);
  return entries.sort((a, b) => a.title.localeCompare(b.title, 'es', { numeric: true, sensitivity: 'base' }));
}
