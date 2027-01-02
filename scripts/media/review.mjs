import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import exifr from 'exifr';
import { gallery, hash, init, json, project, save, source, state } from './files.mjs';
import { verifyObject } from './derive.mjs';
import { run, videoInput } from './scan.mjs';

function check(value, code) {
  if (!value) throw Object.assign(Error(code), { code });
}

async function checkedPath(base, file) {
  const path = resolve(base, file.path);
  check(path.startsWith(base + '/') && await realpath(path) === path, 'UNSAFE_PATH');
  const stat = await lstat(path);
  check(stat.isFile() && stat.size === file.size && stat.mtimeMs === file.mtimeMs, 'STALE_INVENTORY');
  return path;
}

function checkSize({ width, height }, original, limit) {
  const orientation = width === height ? 'square' : width > height ? 'horizontal' : 'vertical';
  check(width > 0 && height > 0 && Math.max(width, height) <= limit &&
    width <= original.width && height <= original.height &&
    orientation === original.orientation &&
    Math.abs(width / height - original.width / original.height) < 0.02, 'INVALID_DIMENSIONS');
}

async function imageInfo(path) {
  const image = sharp(path, { failOn: 'warning' });
  const meta = await image.metadata();
  check(meta.format === 'webp' && !meta.exif && !meta.xmp && !meta.iptc, 'IMAGE_METADATA');
  // Force a complete decode, including the last rows of the image.
  const { width, height, sharpness, entropy } = { ...meta, ...await image.stats() };
  return { width, height, sharpness, entropy };
}

async function inspect(path) {
  const result = await run('ffprobe', ['-v','error',...videoInput,
    '-show_streams','-show_format','-of','json',path], { timeout: 60000 });
  const { streams, format } = JSON.parse(result.stdout);
  const video = streams.find(s => s.codec_type === 'video');
  check(video && Number(video.duration) > 0, 'NO_VIDEO');
  return { video, streams, format };
}

async function videoInfo(path, original) {
  const { video, streams, format } = await inspect(path);
  const audio = streams.find(s => s.codec_type === 'audio');
  const allowed = new Set(['major_brand','minor_version','compatible_brands','encoder','language','handler_name','vendor_id']);
  check([format,...streams].every(s => Object.keys(s.tags ?? {}).every(name => allowed.has(name))), 'VIDEO_METADATA');
  check(streams.every(s => !s.tags?.handler_name ||
    s.tags.handler_name === (s.codec_type === 'video' ? 'VideoHandler' : 'SoundHandler')), 'VIDEO_METADATA');
  check(video.codec_name === 'h264' && video.pix_fmt === 'yuv420p' &&
    streams.length === (original.audio ? 2 : 1) && (!original.audio || audio?.codec_name === 'aac'), 'INVALID_STREAMS');
  check(Math.abs(Number(format.duration) - original.duration) < 1, 'VIDEO_DURATION');
  const audioDelta = audio ? Math.abs(Number(video.duration) - Number(audio.duration)) : 0;
  check(audioDelta < 1, 'AUDIO_DURATION');

  // Inspect top-level MP4 boxes without reading an entire video into memory.
  const file = await open(path, 'r');
  try {
    const header = Buffer.alloc(16);
    let offset = 0;
    for (;;) {
      const { bytesRead } = await file.read(header, 0, 16, offset);
      check(bytesRead >= 8, 'INVALID_MP4');
      const box = header.toString('ascii', 4, 8);
      if (box === 'moov') break;
      check(box !== 'mdat', 'MISSING_FASTSTART');
      const size = header.readUInt32BE();
      const length = size === 1 ? Number(header.readBigUInt64BE(8)) : size;
      check(length >= 8 && Number.isSafeInteger(offset + length), 'INVALID_MP4');
      offset += length;
    }
  } finally { await file.close(); }
  await run('ffmpeg', ['-nostdin','-v','error','-xerror',...videoInput,
    '-threads','4','-i',path,'-map','0:v:0','-map','0:a:0?','-f','null','-'], { timeout: 3600000 });
  return { width: video.width, height: video.height, duration: Number(video.duration), audioDelta };
}

export async function reviewItem(root, item, original) {
  check(item.id === original.id && item.type === original.type && item.orientation === original.orientation, 'STALE_DERIVATIVE');
  const video = item.type === 'video';
  if (!video) check(item.watermarkProfile === 'tbc-watermark-v2', 'WATERMARK_PROFILE');
  check(item.src.endsWith(video ? '.mp4' : '.webp') && item.thumb.endsWith('.webp'), 'INVALID_FORMAT');
  await verifyObject(root, item.src);
  await verifyObject(root, item.thumb);
  const path = join(root, item.src);
  const media = video ? await videoInfo(path, original) : await imageInfo(path);
  checkSize(media, original, video ? 1920 : 2560);
  check(media.width === item.width && media.height === item.height, 'CATALOG_DIMENSIONS');
  const thumb = await imageInfo(join(root, item.thumb));
  checkSize(thumb, item, 640);
  return { media, thumb };
}

// Only compare embedded JPEG previews. Sensor data and EXIF remain private.
const pixels = input => sharp(input).autoOrient().resize(32,32,{fit:'fill'}).toColourspace('srgb').removeAlpha().raw().toBuffer();
function distance(a,b) {
  check(a.length === 3072 && b.length === 3072, 'INVALID_SAMPLE');
  return a.reduce((sum,value,i) => sum + Math.abs(value - b[i]), 0) / a.length;
}

async function reviewRaw(path, file, published, refs) {
  const bytes = await readFile(path);
  const tags = await exifr.parse(bytes, { translateValues:false, gps:false });
  const { ThumbnailOffset: start, ThumbnailLength: size } = tags;
  const preview = Number.isSafeInteger(start) && Number.isSafeInteger(size) &&
    start > 0 && size > 0 && start + size <= bytes.length
    ? bytes.subarray(start, start + size) : await exifr.thumbnail(bytes);
  if (!preview) return { available:false };
  const { width, height, format } = await sharp(preview).metadata();
  check(format === 'jpeg' && width > 0 && height > 0, 'INVALID_RAW_PREVIEW');
  const sample = await pixels(preview);
  const matches = [];
  for (const p of published.filter(p => p.section === file.section && !p.skip)) {
    if (!refs.has(p.id)) refs.set(p.id, await pixels(await checkedPath(gallery,p)));
    matches.push({ id:p.id, mae:distance(sample,refs.get(p.id)) });
  }
  const nearest = matches.sort((a,b) => a.mae - b.mae)[0];
  return { available:true, width, height, nearest, similar:!!nearest && nearest.mae < 6 };
}

async function frame(path, time) {
  const { stdout } = await run('ffmpeg', ['-nostdin','-v','error',...videoInput,
    '-ss',String(time),'-threads','2','-i',path,'-frames:v','1','-vf','scale=32:32',
    '-pix_fmt','rgb24','-f','rawvideo','pipe:1'], { encoding:'buffer', timeout:60000 });
  return stdout;
}

// Align video timestamps, not container duration. A matching sample is not a rights decision.
export async function compareAligned(a,b) {
  const [first, second] = await Promise.all([inspect(a),inspect(b)]);
  const offset = ({ video, format }) => Number(video.start_time ?? 0) - Number(format.start_time ?? 0);
  const duration = Math.min(Number(first.video.duration), Number(second.video.duration));
  const scores = [];
  for (const fraction of [0.1,0.2,0.33,0.5,0.67,0.8,0.9]) {
    const seconds = duration * fraction;
    const [x,y] = await Promise.all([frame(a,seconds + offset(first)),frame(b,seconds + offset(second))]);
    scores.push(distance(x,y));
  }
  const delta = Math.abs(first.video.duration - second.video.duration);
  return { offset: offset(second) - offset(first), scores, similar: delta < 1 && Math.max(...scores) < 6 };
}

async function review({ photosOnly = process.argv.includes('--photos-only') } = {}) {
  const inv = await json(join(state,'inventory.json'));
  const { items } = await json(join(state,'prepared.json'));
  const comparisons = await json(join(state,'comparisons.json'));
  const rawRefs = new Map();
  const results = [];
  const summary = { verified:0, rawPreviews:0, similarRAW:0, similar:0, aligned:0, failed:0 };
  const sourceRecords = inv.originals.filter(f => !photosOnly || f.type === 'photo');
  const candidateItems = items.filter(item => !photosOnly || item.type === 'photo');
  const usable = sourceRecords.filter(f => !f.skip && !f.duplicate);
  const processedRaw = sourceRecords.filter(f=>f.skip==='raw'&&!f.duplicate&&candidateItems.some(i=>i.id===f.id));
  check(usable.length > 0 && usable.length + processedRaw.length === candidateItems.length, 'STALE_CATALOG');
  for (const f of sourceRecords) {
    if (f.duplicate || (f.skip && f.skip !== 'raw')) continue;
    const result = { id:f.id };
    results.push(result);
    try {
      const path = await checkedPath(source,f);
      check(await hash(path) === f.id, 'SOURCE_DIGEST');
      if (f.skip === 'raw') {
        result.raw = await reviewRaw(path,f,inv.published,rawRefs);
        if (result.raw.available) summary.rawPreviews++;
        if (result.raw.similar) summary.similarRAW++;
      const item = candidateItems.find(i=>i.id===f.id);
        if (item) { result.verified=await reviewItem(state,item,f); summary.verified++; }
        continue;
      }
      const item = candidateItems.find(i => i.id === f.id);
      check(item, 'MISSING_DERIVATIVE');
      result.verified = await reviewItem(state,item,f);
      summary.verified++;
      const comparison = comparisons.find(c => c.id === f.id);
      check(comparison, 'STALE_COMPARISON');
      if (comparison.similar) summary.similar++;
      else if (f.type === 'video') {
        const candidates = inv.matches.find(m => m.id === f.id).candidates;
        const candidate = inv.published.find(p => candidates.includes('/galeria/' + p.path.split('/').map(encodeURIComponent).join('/')));
        if (candidate && candidates.length === 1) {
          result.aligned = await compareAligned(path,await checkedPath(gallery,candidate));
          if (result.aligned.similar) summary.aligned++;
        }
      }
    } catch (error) {
      result.error = error.code ?? error.name;
      summary.failed++;
    }
  }
  await save(join(state,'reports','review-' + Date.now() + '-' + randomUUID() + '.json'), {summary,results});
  console.log(summary);
  if (summary.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  try {
    const git = (...args) => execFileSync('git', args, { cwd:project, encoding:'utf8' }).trim();
    check(['agentes-tbcweb','tbc-plug-and-publish','tbc-free-media-infrastructure-2027'].includes(git('branch','--show-current')) &&
      git('remote','get-url','origin') === 'https://github.com/Liquenson/tbcourcompany.git', 'WRONG_REPOSITORY');
    await init();
    await review();
  } catch (error) {
    console.error('Revisión interrumpida', error.code ?? error.name);
    process.exitCode = 1;
  }
}
