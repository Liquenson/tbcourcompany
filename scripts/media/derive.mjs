import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { lstat, rename } from 'node:fs/promises';
import sharp from 'sharp';
import { hash, json, retry, save } from './files.mjs';
import { probe, run } from './scan.mjs';

const profile = 'web-v1';
const fit = size => ({ width: size, height: size, fit: 'inside', withoutEnlargement: true });
const ffmpeg = args => run('ffmpeg', ['-nostdin','-v','error','-xerror','-n','-protocol_whitelist','file',...args], { timeout: 3600000 });

export async function verifyObject(root, key) {
  if (!/^objects\/[a-f0-9]{64}\.(mp4|webp)$/.test(key) ||
      await hash(join(root, key)) !== key.slice(8, 72)) throw Error('Objeto ausente o corrupto');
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
      meta.format !== (video ? 'h264' : 'webp') ||
      Math.abs(meta.width / meta.height - file.width / file.height) > 0.02 ||
      (video && !(Math.abs(meta.duration - file.duration) < 1))) throw Error('Derivado inválido');
  const stat = await lstat(input);
  if (stat.size !== file.size || stat.mtimeMs !== file.mtimeMs || await hash(input) !== file.id)
    throw Error('Cambió el original durante la conversión');
  const src = await store(root, output, ext);
  const thumb = await store(root, thumbnail, '.webp');
  return { id: file.id, type: file.type, orientation: file.orientation, src, thumb, width: meta.width, height: meta.height };
}

export async function sync(source, root, report, log = console.log) {
  const items = [];
  let reused = 0;
  for (const file of report.originals) {
    if (file.skip || file.duplicate) continue;
    const path = join(root, 'cache', profile + '-' + file.id + '.json');
    let item;
    try {
      item = await json(path);
      if (item.id !== file.id || item.type !== file.type || item.orientation !== file.orientation) throw Error();
      await verifyObject(root, item.src);
      await verifyObject(root, item.thumb);
      reused++;
    } catch {
      item = await retry(() => convert(source, root, file), 2);
      await save(path, item);
      log('Derivado verificado ' + (items.length + 1));
    }
    items.push(item);
  }
  await save(join(root,'prepared.json'), { version: 1, items });
  return { prepared: items.length, reused };
}
