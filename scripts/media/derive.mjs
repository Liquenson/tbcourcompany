import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve, sep } from 'node:path';
import { lstat, realpath, rename, unlink } from 'node:fs/promises';
import sharp from 'sharp';
import { directory, hash, json, retry, save } from './files.mjs';
import { probe, run, videoInput } from './scan.mjs';

const fit = size => ({ width: size, height: size, fit: 'inside', withoutEnlargement: true });
const ffmpeg = args => run('ffmpeg', ['-nostdin','-v','error','-xerror','-n','-threads','2',
  '-filter_threads','2','-filter_complex_threads','2',...videoInput,...args], { timeout: 3600000 });
export const pagesLimit = 25 * 1024 * 1024;
const target = 24 * 1024 * 1024;
const audioRate = 128000;
const watermarkProfile = 'tbc-watermark-v2';
sharp.concurrency(1);
sharp.cache({ memory: 128, files: 16, items: 24 });

function renderWatermark(background, output) {
  try {
    execFileSync('python3', [resolve('scripts/plug/watermark_cli.py'), '--background', background,
      '--output', output], { stdio:'ignore', timeout:120000, env:{ ...process.env, PYTHONDONTWRITEBYTECODE:'1' } });
  } catch (error) {
    throw Object.assign(Error('Marca de agua oficial no disponible'), { code:'WATERMARK_RENDER_FAILED', cause:error });
  }
}

async function checkSize(path) {
  if ((await lstat(path)).size > pagesLimit)
    throw Object.assign(Error('Archivo demasiado grande para Pages'), { code:'PAGES_SIZE_LIMIT' });
}

// Presupuesto conservador para H.264. La calidad percibida requiere revisión editorial.
export function videoBudget({ duration, fps, width, height, audio }) {
  const [numerator, denominator] = String(fps).split('/').map(Number);
  const rate = numerator / denominator;
  const bits = Math.min(12000000, Math.floor(target * 8 / duration) - (audio ? audioRate : 0));
  if (Number.isFinite(duration) && duration > 0 && Number.isFinite(rate) && rate > 0 && bits >= 1000000) {
    for (const edge of [1920,1600,1280]) {
      const ratio = Math.min(1, edge / Math.max(width,height));
      if (bits >= 0.04 * width * height * ratio ** 2 * rate) return { bits, edge };
    }
  }
  throw Object.assign(Error('Requiere edición para ajustarse a Pages'), { code:'VIDEO_REVIEW_REQUIRED' });
}

async function encode(input, output, file, optimized) {
  const budget = optimized ? videoBudget(file) : undefined;
  const edge = budget?.edge ?? 1920;
  const args = ['-i',input,'-map','0:v:0','-map_metadata','-1','-map_chapters','-1',
    '-vf',`scale=w='min(iw,${edge})':h='min(ih,${edge})':force_original_aspect_ratio=decrease:force_divisible_by=2`,
    '-c:v','libx264','-threads','2','-pix_fmt','yuv420p'];
  if (budget) {
    args.push('-preset','fast','-b:v',String(budget.bits),'-passlogfile',output + '.pass');
    await ffmpeg([...args,'-pass','1','-an','-f','null','-']);
    args.push('-pass','2');
  } else args.push('-preset','veryfast','-crf','21');
  await ffmpeg([...args,'-map','0:a:0?','-c:a','aac','-b:a',String(audioRate),'-movflags','+faststart',output]);
}

export async function verifyObject(root, key) {
  if (typeof key !== 'string' || !/^objects\/[a-f0-9]{64}\.(mp4|webp)$/.test(key) ||
      await hash(join(root, key)) !== key.slice(8, 72)) throw Error('Objeto ausente o corrupto');
}

export async function verifyPrepared(root, item, file, categories) {
  const video = file.type === 'video';
  if (item.id !== file.id || item.type !== file.type || item.orientation !== file.orientation ||
      typeof item.src !== 'string' || !item.src.endsWith(video ? '.mp4' : '.webp') ||
      typeof item.thumb !== 'string' || !item.thumb.endsWith('.webp') ||
      !Number.isSafeInteger(item.width) || !Number.isSafeInteger(item.height) ||
      item.width <= 0 || item.height <= 0 || item.width > file.width || item.height > file.height ||
      Math.max(item.width, item.height) > (video ? 1920 : 2560) ||
      Math.abs(item.width / item.height - file.width / file.height) > 0.02 ||
      (!video && item.watermarkProfile !== watermarkProfile) ||
      (!video && categories !== undefined && (!Array.isArray(item.categories) ||
        JSON.stringify(item.categories) !== JSON.stringify(categories)))) throw Error('Caché incompatible');
  await verifyObject(root, item.src);
  await verifyObject(root, item.thumb);
  await checkSize(join(root, item.src));
  await checkSize(join(root, item.thumb));
}

async function store(root, path, ext) {
  const key = 'objects/' + await hash(path) + ext;
  await directory(join(root,'objects'));
  await rename(path, join(root, key));
  return key;
}

// La fuente y la caché pueden haber cambiado desde el inventario.
async function checkedInput(source, file) {
  const input = resolve(source, file.path);
  if (!input.startsWith(resolve(source) + sep) || await realpath(input) !== input)
    throw Object.assign(Error('Ruta de origen no válida'), { code:'UNSAFE_SOURCE' });
  const stat = await lstat(input);
  if (!stat.isFile() || stat.size !== file.size || stat.mtimeMs !== file.mtimeMs)
    throw Object.assign(Error('Original cambiado tras el inventario'), { code:'STALE_SOURCE' });
  return input;
}

async function convert(source, root, file, optimized, categories = []) {
  const input = await checkedInput(source, file);
  await directory(join(root,'work'));
  await directory(join(root,'objects'));
  const video = file.type === 'video';
  const base = join(root, 'work', randomUUID());
  const ext = video ? '.mp4' : '.webp';
  let output = base + ext;
  const thumbnail = base + '.thumb.webp';
  if (video) {
    await encode(input, output, file, optimized);
    if (!optimized && (await lstat(output)).size > pagesLimit) {
      output = base + '.pages.mp4';
      await encode(input, output, file, true);
    }
    await checkSize(output);
    await ffmpeg(['-ss',String(Math.min(1, file.duration / 3)),'-i',output,'-frames:v','1',
      '-vf',"scale=w='min(iw,640)':h='min(ih,640)':force_original_aspect_ratio=decrease",'-c:v','libwebp','-quality','80',thumbnail]);
  } else {
    const preview = base + '.watermark-input.png';
    const overlay = base + '.watermark-overlay.png';
    try {
      await sharp(input, { failOn:'error' }).rotate().resize(fit(2560)).png({ compressionLevel:1 }).toFile(preview);
      renderWatermark(preview, overlay);
      await sharp(preview, { failOn:'error' }).composite([{ input:overlay }])
        .webp({ quality:90, effort:5 }).toFile(output);
    } finally {
      for (const temporary of [preview,overlay]) {
        try { await unlink(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    }
    await checkSize(output);
    await sharp(output).resize(fit(640)).webp({ quality: 80 }).toFile(thumbnail);
  }
  await checkSize(thumbnail);
  const meta = await probe(output, file.type);
  const thumbMeta = await probe(thumbnail, 'photo');
  if (thumbMeta.format !== 'webp' || !thumbMeta.width || !meta.width ||
      thumbMeta.hasExif || meta.hasExif || Math.max(thumbMeta.width, thumbMeta.height) > 640 ||
      Math.abs(thumbMeta.width / thumbMeta.height - meta.width / meta.height) > 0.02 ||
      meta.format !== (video ? 'h264' : 'webp') ||
      Math.abs(meta.width / meta.height - file.width / file.height) > 0.02 ||
      (video && meta.audio !== (file.audio ? 'aac' : undefined)) ||
      (video && !(Math.abs(meta.duration - file.duration) < 1))) throw Error('Derivado inválido');
  if (await hash(await checkedInput(source, file)) !== file.id)
    throw Error('Cambió el original durante la conversión');
  const src = await store(root, output, ext);
  const thumb = await store(root, thumbnail, '.webp');
  return { id:file.id, type:file.type, orientation:file.orientation, src, thumb,
    width:meta.width, height:meta.height, ...(!video ? { watermarkProfile, categories } : {}) };
}

export async function sync(source, root, report, log = console.log, options = {}) {
  const previous = await json(join(root,'prepared.json'), { items: [] });
  if (report.originals.some(f => !/^[a-f0-9]{64}$/.test(f.id))) throw Error('Identificador no válido');
  const previousById = new Map(previous.items.map(item => [item.id,item]));
  const types = options.types === undefined ? null : new Set(options.types);
  const selected = file => !types || types.has(file.type);
  const current = new Set(report.originals.filter(f => selected(f) &&
    (!f.skip || (f.skip === 'raw' && previousById.has(f.id))) && !f.duplicate).map(f => f.id));
  if (previous.items.some(item => selected(item) && !current.has(item.id)))
    throw Object.assign(Error(), { code: 'PREPARED_REMOVAL_BLOCKED' });
  const items = previous.items.filter(item => !selected(item));
  let reused = 0;
  let generated = 0;
  const batchLimit = options.batchLimit;
  if (batchLimit !== undefined && (!Number.isSafeInteger(batchLimit) || batchLimit < 1))
    throw Error('Límite de lote inválido');
  const categoriesById = new Map();
  for (const file of report.originals) {
    if (file.type !== 'photo' || file.skip || !file.id) continue;
    const category = file.path.split('/').slice(0,-1).map(segment => segment.normalize('NFKD')
      .replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))
      .filter(Boolean).join('/');
    const categories = categoriesById.get(file.id) ?? new Set();
    categories.add(category || 'fotografias');
    categoriesById.set(file.id,categories);
  }
  for (const file of report.originals) {
    if (!selected(file)) continue;
    const categories = file.type === 'photo' ? [...(categoriesById.get(file.id) ?? [])].sort() : [];
    if (file.skip === 'raw' && previousById.has(file.id) && !file.duplicate) {
      const cached = previousById.get(file.id);
      const item = file.type === 'photo' && Array.isArray(cached.categories)
        ? cached : { ...cached, categories };
      await checkedInput(source,file);
      await verifyPrepared(root,item,file,categories);
      items.push(item);
      reused++;
      continue;
    }
    if (file.skip || file.duplicate) continue;
    await checkedInput(source, file);
    // Los índices web-v1 se mantienen como respaldo de los MP4 anteriores.
    const legacy = join(root, 'cache', 'web-v1-' + file.id + '.json');
    const path = file.type === 'video' ? join(root, 'cache', 'pages-v1-' + file.id + '.json') : legacy;
    let item;
    try {
      item = await json(path, null) ?? await json(legacy);
      await verifyPrepared(root, item, file, categories);
      reused++;
    } catch (error) {
      const old = previousById.get(file.id);
      if (old) {
        try { await verifyPrepared(root,old,file,categories); item=old; reused++; }
        catch { item=null; }
      }
      if (item) { items.push(item); continue; }
      if (batchLimit !== undefined && generated >= batchLimit) continue;
      const optimized = error.code === 'PAGES_SIZE_LIMIT';
      item = await retry(() => convert(source, root, file, optimized, categories), 2,
        e => !['VIDEO_REVIEW_REQUIRED','PAGES_SIZE_LIMIT','UNSAFE_SOURCE','STALE_SOURCE'].includes(e.code));
      await save(path, item);
      generated++;
      log('Derivado verificado ' + (items.length + 1));
    }
    items.push(item);
  }
  if (JSON.stringify(items) !== JSON.stringify(previous.items) || !previous.version) {
    if (previous.items.length) await save(join(root,'reports',randomUUID() + '-prepared.json'), previous);
    await save(join(root,'prepared.json'), { version: 1, items });
  }
  return { prepared: items.length, reused, ...(batchLimit === undefined ? {} : { generated }) };
}
