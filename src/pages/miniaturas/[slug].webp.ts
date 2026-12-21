import { resolve } from 'node:path';
import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { getArchiveEntries } from '../../lib/archive';

// Only public fallback photos. Dynamic items already have their own thumbnail.
export function getStaticPaths() {
  return getArchiveEntries()
    .filter(entry => entry.type === 'photo' && !entry.thumb)
    .map(entry => ({
      params: { slug: entry.slug },
      props: { file: resolve('public', decodeURIComponent(entry.src.slice(1))) },
    }));
}

export const GET: APIRoute = async ({ props }) => {
  const bytes = await sharp(props.file)
    .autoOrient()
    .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/webp' } });
};
