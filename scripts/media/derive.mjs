import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { lstat, rename } from 'node:fs/promises';
import sharp from 'sharp';
import { hash, json, retry, save } from './files.mjs';
import { probe, run, videoInput } from './scan.mjs';

const profile = 'web-v1';
const fit = size => ({ width: size, height: size, fit: 'inside', withoutEnlargement: true });
const ffmpeg = args => run('ffmpeg', ['-nostdin','-v','error','-xerror','-n',...videoInput,...args], { timeout: 3600000 });

export async function verifyObject(root, key) {
  if (typeof key !== 'string' || !/^objects\/[a-f0-9]{64}\.(mp4|webp)$/.test(key) ||
      await hash(join(root, key)) !== key.slice(8, 72)) throw Error('Objeto ausente o corrupto');
}

export async function verifyPrepared(root, item, file) {
  const video = file.type === 'video';
  if (item.id !== file.id || item.type !== file.type || item.orientation !== file.orientation ||
      typeof item.src !== 'string' || !item.src.endsWith(video ? '.mp4' : '.webp') ||
      typeof item.thumb !== 'string' || !item.thumb.endsWith('.webp') ||
      !Number.isSafeInteger(item.width) || !Number.isSafeInteger(item.height) ||
      item.width <= 0 || item.height <= 0 || item.width > file.width || item.height > file.height ||
      Math.max(item.width, item.height) > (video ? 1920 : 2560) ||
      Math.abs(item.width / item.height - file.width / file.height) > 0.02) throw Error('Caché incompatible');
  await verifyObject(root, item.src);
  await verifyObject(root, item.thumb);
}

async function store(root, path, ext) {
  const key = 'objects/' + await hash(path) + ext;
  await rename(path, join(root, key));
  return key;
}

async function convert(source, root, file) {
  const input = join(source, file.path);
  const video = file.type === 'video';
  const base = join(root, 'work', randomUUID());
  const ext = video ? '.mp4' : '.webp';
  const output = base + ext;
  const thumbnail = base + '.thumb.webp';
  if (video) {
    await ffmpeg(['-i',input,'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1',
      '-vf',"scale=w='min(iw,1920)':h='min(ih,1920)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-c:v','libx264','-threads','6','-preset','veryfast','-crf','21','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','128k','-movflags','+faststart',output]);
    await ffmpeg(['-ss',String(Math.min(1, file.duration / 3)),'-i',output,'-frames:v','1',
      '-vf',"scale=w='min(iw,640)':h='min(ih,640)':force_original_aspect_ratio=decrease",'-c:v','libwebp','-quality','80',thumbnail]);
  } else {
    await sharp(input).autoOrient().resize(fit(2560)).webp({ quality: 86 }).toFile(output);
    await sharp(output).resize(fit(640)).webp({ quality: 80 }).toFile(thumbnail);
  }
  const meta = await probe(output, file.type);
  const thumbMeta = await probe(thumbnail, 'photo');
  if (thumbMeta.format !== 'webp' || !thumbMeta.width || !meta.width ||
      thumbMeta.hasExif || meta.hasExif || Math.max(thumbMeta.width, thumbMeta.height) > 640 ||
      Math.abs(thumbMeta.width / thumbMeta.height - meta.width / meta.height) > 0.02 ||
      meta.format !== (video ? 'h264' : 'webp') ||
      Math.abs(meta.width / meta.height - file.width / file.height) > 0.02 ||
      (video && meta.audio !== (file.audio ? 'aac' : undefined)) ||
      (video && !(Math.abs(meta.duration - file.duration) < 1))) throw Error('Derivado inválido');
  const stat = await lstat(input);
  if (stat.size !== file.size || stat.mtimeMs !== file.mtimeMs || await hash(input) !== file.id)
    throw Error('Cambió el original durante la conversión');
  const src = await store(root, output, ext);
  const thumb = await store(root, thumbnail, '.webp');
  return { id: file.id, type: file.type, orientation: file.orientation, src, thumb, width: meta.width, height: meta.height };
}

export async function sync(source, root, report, log = console.log) {
  const previous = await json(join(root,'prepared.json'), { items: [] });
  if (report.originals.some(f => !/^[a-f0-9]{64}$/.test(f.id))) throw Error('Identificador no válido');
  const current = new Set(report.originals.filter(f => !f.skip && !f.duplicate).map(f => f.id));
  if (previous.items.some(item => !current.has(item.id)))
    throw Object.assign(Error(), { code: 'PREPARED_REMOVAL_BLOCKED' });
  const items = [];
  let reused = 0;
  for (const file of report.originals) {
    if (file.skip || file.duplicate) continue;
    const path = join(root, 'cache', profile + '-' + file.id + '.json');
    let item;
    try {
      item = await json(path);
      await verifyPrepared(root, item, file);
      reused++;
    } catch {
      item = await retry(() => convert(source, root, file), 2);
      await save(path, item);
      log('Derivado verificado ' + (items.length + 1));
    }
    items.push(item);
  }
  if (JSON.stringify(items) !== JSON.stringify(previous.items) || !previous.version) {
    if (previous.items.length) await save(join(root,'reports',randomUUID() + '-prepared.json'), previous);
    await save(join(root,'prepared.json'), { version: 1, items });
  }
  return { prepared: items.length, reused };
}
