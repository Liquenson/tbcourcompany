import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { hash, json, save, source, state } from './files.mjs';
import { reviewItem } from './review.mjs';

process.umask(0o077);
sharp.concurrency(1);
sharp.cache({ memory: 128, files: 16, items: 24 });
const inventoryPath = join(state, 'inventory.json');
const preparedPath = join(state, 'prepared.json');
const progressPath = join(state, 'photo-qc.json');
const inventory = await json(inventoryPath);
const prepared = await json(preparedPath);
if (inventory.sourceRoot !== source) throw Error('SOURCE_ROOT_UNVERIFIED');
const inventorySha256 = await hash(inventoryPath);
const preparedSha256 = await hash(preparedPath);
const photos = inventory.originals.filter(file => file.type === 'photo' && !file.skip && !file.duplicate);
const items = new Map(prepared.items.filter(item => item.type === 'photo').map(item => [item.id, item]));
if (photos.length !== items.size || photos.some(file => !items.has(file.id))) throw Error('STALE_PHOTO_PREPARATION');
let progress = await json(progressPath, { version: 1, inventorySha256, preparedSha256, items: {} });
if (progress.version !== 1 || progress.inventorySha256 !== inventorySha256 ||
    progress.preparedSha256 !== preparedSha256 || typeof progress.items !== 'object')
  progress = { version: 1, inventorySha256, preparedSha256, items: {} };
let failed = 0;
function resources() {
  const text = execFileSync('sensors', [], { encoding: 'utf8', timeout: 5000 });
  const match = text.match(/Package id 0:\s*\+([0-9.]+)°C/);
  if (!match) throw Error('CPU_TEMPERATURE_UNAVAILABLE');
  const mem = Number((awaitReadFile('/proc/meminfo').match(/^MemAvailable:\s+(\d+)/m) ?? [])[1]) * 1024;
  const psi = Number((awaitReadFile('/proc/pressure/memory').match(/some avg10=([0-9.]+)/) ?? [])[1]);
  return { temperature: Number(match[1]), memory: mem, psi };
}
function awaitReadFile(path) {
  return execFileSync('cat', [path], { encoding: 'utf8', timeout: 5000 });
}
async function coolBeforeWork(force = false) {
  const initial = resources();
  if (initial.temperature >= 87) throw Error('THERMAL_LIMIT_REACHED');
  if (!force && initial.temperature <= 75 && initial.memory >= 1024 ** 3 && initial.psi < 5) return;
  let clearSince = null;
  for (;;) {
    const r = resources();
    if (r.temperature >= 87) throw Error('THERMAL_LIMIT_REACHED');
    const safe = r.temperature <= 75 && r.memory >= 1024 ** 3 && r.psi < 5;
    if (!safe) clearSince = null;
    else if (clearSince === null) clearSince = Date.now();
    if (clearSince !== null && Date.now() - clearSince >= 30000) return;
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
}
for (const [index, original] of photos.entries()) {
  if (progress.items[original.id]?.status === 'verified') continue;
  await coolBeforeWork();
  const item = items.get(original.id);
  try {
    const result = await reviewItem(state, item, original);
    progress.items[original.id] = { status: 'verified', result, checkedAt: new Date().toISOString() };
  } catch (error) {
    progress.items[original.id] = { status: 'failed', code: /^[A-Z0-9_]{1,60}$/.test(error.code ?? '') ? error.code : 'QC_FAILED',
      checkedAt: new Date().toISOString() };
    failed++;
  }
  await save(progressPath, progress);
  console.log({ checked: index + 1, total: photos.length, status: progress.items[original.id].status });
  const after = resources();
  if (after.temperature >= 87) throw Error('THERMAL_LIMIT_REACHED');
  if (after.temperature > 80 || after.memory < 1024 ** 3 || after.psi >= 5) await coolBeforeWork(true);
  if (failed) break;
}
const values = Object.values(progress.items);
const summary = { sourcePhotoPaths: inventory.originals.filter(file => file.type === 'photo' && !file.skip).length,
  uniquePhotoShas: photos.length, verified: values.filter(value => value.status === 'verified').length,
  failed: values.filter(value => value.status === 'failed').length,
  technicalOnly: true, visualArtisticApproval: 'not asserted',
  report: join(state, 'reports', `photo-qc-${Date.now()}-${randomUUID()}.json`) };
await save(summary.report, { ...summary, inventorySha256, preparedSha256 });
console.log(summary);
if (summary.failed || summary.verified !== photos.length) process.exitCode = 1;
