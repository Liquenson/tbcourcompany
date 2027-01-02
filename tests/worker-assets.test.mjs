import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile, truncate } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const checker = resolve('scripts/media/worker-assets-check.mjs');
const header = '/*\n  X-Content-Type-Options: nosniff\n';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'tbc-worker-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, '_headers'), header);
  return root;
}

function run(root, mode = '--production') {
  return spawnSync(process.execPath, [checker, root, mode], { encoding: 'utf8' });
}

test('allows the bounded synthetic asset deployment in test mode', async t => {
  const root = await fixture(t);
  await writeFile(join(root, 'probe.txt'), 'synthetic');
  assert.equal(run(root, '--test').status, 0);
});

test('rejects synthetic probe asset in production mode', async t => {
  const root = await fixture(t);
  await writeFile(join(root, 'probe.txt'), 'synthetic');
  assert.match(run(root).stderr, /TEST_ASSET_IN_PRODUCTION/);
});

test('rejects original/raw filenames and symlinks', async t => {
  const rawRoot = await fixture(t);
  await writeFile(join(rawRoot, 'camera.ARW'), 'not an original');
  assert.match(run(rawRoot, '--test').stderr, /PRIVATE_ORIGINAL_REJECTED/);

  const linkRoot = await fixture(t);
  await symlink('/etc/hostname', join(linkRoot, 'outside.txt'));
  assert.match(run(linkRoot, '--test').stderr, /SYMLINK_REJECTED/);
});

test('blocks MP4 and HLS delivery on the Free plan', async t => {
  const root = await fixture(t);
  await mkdir(join(root, 'objects'));
  await writeFile(join(root, 'objects', `${'a'.repeat(64)}.mp4`), 'video fixture');
  assert.match(run(root).stderr, /VIDEO_DELIVERY_BLOCKED_ON_FREE/);
});

test('rejects assets larger than the internal 24 MiB ceiling', async t => {
  const root = await fixture(t);
  const file = join(root, 'probe.txt');
  await writeFile(file, '');
  await truncate(file, 24 * 1024 * 1024 + 1);
  assert.match(run(root, '--test').stderr, /FILE_OVER_24_MIB/);
});

test('requires content-addressed WebP bytes to match their SHA-256 name', async t => {
  const root = await fixture(t);
  const bytes = Buffer.from('small, synthetic webp test bytes');
  const digest = createHash('sha256').update(bytes).digest('hex');
  await mkdir(join(root, 'objects'));
  await writeFile(join(root, 'objects', `${digest}.webp`), bytes);
  await writeFile(join(root, 'catalog.json'), JSON.stringify({ items: [{ src: `objects/${digest}.webp`, thumb: `objects/${digest}.webp` }] }));
  assert.equal(run(root).status, 0);
  await writeFile(join(root, 'objects', `${digest}.webp`), 'changed');
  assert.match(run(root).stderr, /OBJECT_DIGEST_MISMATCH/);
});

test('rejects catalogue references missing from the static asset set', async t => {
  const root = await fixture(t);
  await writeFile(join(root, 'catalog.json'), JSON.stringify({ items: [{ src: 'objects/missing.webp', thumb: 'objects/missing.webp' }] }));
  assert.match(run(root).stderr, /CATALOG_REFERENCE_MISSING/);
});
