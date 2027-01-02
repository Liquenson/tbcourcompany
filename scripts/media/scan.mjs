import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { constants } from 'node:fs';
import { extname, join, basename } from 'node:path';
import { lstat, open, readdir, readFile, realpath } from 'node:fs/promises';
import sharp from 'sharp';
import exifr from 'exifr';
import { hash, retry } from './files.mjs';

export const run = promisify(execFile);
// Evita interpretar listas de reproducción o referencias a otros archivos como vídeos.
export const videoInput = ['-protocol_whitelist','file','-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm'];
export const groups = [
  ['01 — FOTOGRAFÍA/Formato vertical', 'fotografias/vertical'],
  ['02 — FOTOGRAFÍA/Formato horizontal', 'fotografias/horizontal'],
  ['03 — VIDEOGRAFÍA/Vídeo vertical', 'videos/vertical'],
  ['04 — VIDEOGRAFÍA/Vídeo horizontal', 'videos/horizontal'],
];

async function* walk(root, sub = '') {
  const dir = sub ? join(root, sub) : root;
  if (await realpath(dir) !== dir) throw Error('Enlace de directorio rechazado');
  for (const name of (await readdir(dir)).sort()) {
    const path = sub ? join(sub, name) : name;
    const stat = await lstat(join(root, path));
    if (stat.isDirectory()) yield* walk(root, path);
    else if (stat.isFile()) yield { path, size: stat.size, mtimeMs: stat.mtimeMs };
    else throw Error('Enlace o archivo especial rechazado');
  }
}

async function isAppleDouble(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const header = Buffer.alloc(4);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    return bytesRead === 4 && header.equals(Buffer.from([0x00,0x05,0x16,0x07]));
  } finally { await file.close(); }
}

export async function probe(path, type) {
  if (type === 'video') {
    const { stdout } = await run('ffprobe', ['-v','error',...videoInput,
      '-show_streams','-show_format',
      '-of','json',path], { timeout: 60000 });
    const data = JSON.parse(stdout);
    const v = data.streams.find(s => s.codec_type === 'video');
    if (!v || !Number.isFinite(Number(data.format.duration)) || !(Number(data.format.duration) > 0))
      throw Error('Vídeo sin pista o duración válida');
    const rotation = v.side_data_list?.find(x => x.rotation)?.rotation || Number(v.tags?.rotate) || 0;
    const swap = Math.abs(rotation) % 180 === 90;
    return { format: v.codec_name, width: swap ? v.height : v.width, height: swap ? v.width : v.height,
      rotation, fps: v.avg_frame_rate, duration: Number(data.format.duration),
      audio: data.streams.find(s => s.codec_type === 'audio')?.codec_name };
  }
  if (/\.arw$/i.test(path)) {
    const data = await exifr.parse(await readFile(path), { translateValues: false, gps: false });
    const swap = data.Orientation >= 5;
    return { format: 'arw', width: swap ? data.ExifImageHeight : data.ExifImageWidth,
      height: swap ? data.ExifImageWidth : data.ExifImageHeight, exifOrientation: data.Orientation };
  }
  const m = await sharp(path).metadata();
  return { format: m.format, width: m.autoOrient.width, height: m.autoOrient.height,
    exifOrientation: m.orientation, space: m.space, hasExif: !!m.exif, pages: m.pages };
}

function stem(path) {
  return basename(path, extname(path)).normalize('NFC').toLowerCase();
}

export async function inventory(root, published, previous = []) {
  const known = new Map(previous.map(f => [f.path, f]));
  const files = [];
  const seen = new Set();
  if (published) {
    try { if (!(await lstat(root)).isDirectory()) throw Error('Catálogo heredado no válido'); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  }
  const sources = published ? groups.map(([, section]) => section) : [''];
  for (const sourceSection of sources) {
    for await (const file of walk(root, sourceSection)) {
      const videoExt = /\.(mp4|mov|webm|m4v)$/i.test(file.path);
      const photoExt = /\.(avif|heic|heif|png|jpe?g|webp|tiff?|arw)$/i.test(file.path);
      if (!published && !videoExt && !photoExt) continue;
      const type = published ? (sourceSection.startsWith('videos') ? 'video' : 'photo') : videoExt ? 'video' : 'photo';
      const section = published ? sourceSection : undefined;
      const absolute = join(root, file.path);
      const old = known.get(file.path);
      let record;
      if (old && old.size === file.size && old.mtimeMs === file.mtimeMs) {
        if (!/^[a-f0-9]{64}$/.test(old.id) || old.type !== type || (section && old.section !== section))
          throw Error('Inventario no válido, recalcular con --full');
        record = { ...old };
      } else {
        const id = await retry(() => hash(absolute));
        record = { ...file, id, type, section: section ?? 'pending' };
        const allowed = type === 'photo' ? /\.(avif|heic|heif|png|jpe?g|webp|tiff?|arw)$/i : /\.(mp4|mov|webm|m4v)$/i;
        if (!allowed.test(file.path)) record.skip = 'unsupported';
        else if (await isAppleDouble(absolute)) record.skip = 'auxiliary';
        else {
          let meta;
          try { meta = await retry(() => probe(absolute, type)); }
          catch {
            // A stable but malformed/unsupported candidate is quarantined in the inventory;
            // one bad camera file must not abort verification of the rest of the library.
            record.skip = 'review';
            record.scanIssue = 'invalid-media';
          }
          if (meta) {
            const orientation = meta.width === meta.height ? 'square'
              : meta.width > meta.height ? 'horizontal' : 'vertical';
            record.section = section ?? `${type === 'video' ? 'videos' : 'fotografias'}/${orientation}`;
            Object.assign(record, meta, { orientation });
            if (!meta.width || !meta.height) record.skip = 'review';
            else if (meta.format === 'arw') record.skip = 'raw';
            else if (type === 'photo' && !['heif','png','jpeg','webp','tiff'].includes(meta.format)) record.skip = 'unsupported';
            else if (meta.pages > 1 || (section && !section.endsWith(orientation))) record.skip = 'review';
          }
        }
        const end = await lstat(absolute);
        if (end.size !== file.size || end.mtimeMs !== file.mtimeMs) throw Error('Original en escritura, reintentar');
      }
      record.duplicate = seen.has(record.id);
      if (!record.skip) seen.add(record.id);
      files.push(record);
    }
  }
  return files;
}

export async function scan(source, gallery, cache = {}) {
  const originals = await inventory(source, false, cache.originals);
  const published = await inventory(gallery, true, cache.published);
  const matched = new Set();
  const matches = originals.map(file => {
    const exact = published.filter(p => p.id === file.id);
    const candidates = exact.length ? exact : published.filter(p => p.section === file.section && stem(p.path) === stem(file.path));
    for (const p of candidates) matched.add(p.path);
    return { id: file.id, status: exact.length ? 'exact' : candidates.length ? 'candidate' : 'unmatched',
      candidates: candidates.map(p => '/galeria/' + p.path.split('/').map(encodeURIComponent).join('/')) };
  });
  const legacyOnly = published.filter(p => !matched.has(p.path)).map(p => p.path);
  return { originals, published, matches, legacyOnly };
}
