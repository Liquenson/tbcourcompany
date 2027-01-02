import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { hash, json, save, source, state } from './files.mjs';
import { scan } from './scan.mjs';
import { gallery } from './files.mjs';

process.umask(0o077);
const inventoryPath = join(state, 'inventory.json');
const before = await json(inventoryPath);
if (before.sourceRoot !== source) throw Error('SOURCE_ROOT_UNVERIFIED');
const beforeDigest = await hash(inventoryPath);
const after = await scan(source, gallery);
after.sourceRoot = source;
const oldByPath = new Map(before.originals.map(item => [item.path, item]));
const newByPath = new Map(after.originals.map(item => [item.path, item]));
const missing = [...oldByPath.keys()].filter(path => !newByPath.has(path));
const added = [...newByPath.keys()].filter(path => !oldByPath.has(path));
const changed = [...oldByPath].filter(([path, item]) => newByPath.has(path) &&
  (item.id !== newByPath.get(path).id || item.size !== newByPath.get(path).size ||
    item.mtimeMs !== newByPath.get(path).mtimeMs)).map(([path]) => path);
const report = { at: new Date().toISOString(), sourceRoot: source,
  beforeInventorySha256: beforeDigest, sourcePathsBefore: before.originals.length,
  sourcePathsAfter: after.originals.length, uniqueSourceSha256After: new Set(after.originals.map(item => item.id)).size,
  unchangedSha256AndStat: missing.length === 0 && added.length === 0 && changed.length === 0,
  missingCount: missing.length, addedCount: added.length, changedCount: changed.length,
  inventorySha256After: null };
await save(join(state, 'reports', `source-integrity-${Date.now()}-${randomUUID()}.json`), report);
if (missing.length || added.length || changed.length) throw Error('SOURCE_CHANGED_DURING_PROCESSING');
await save(inventoryPath, after);
report.inventorySha256After = await hash(inventoryPath);
await save(join(state, 'reports', `source-integrity-final-${Date.now()}.json`), report);
console.log({ sourcePaths: report.sourcePathsAfter, uniqueSourceSha256: report.uniqueSourceSha256After,
  unchangedSha256AndStat: report.unchangedSha256AndStat });
