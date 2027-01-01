import { join } from 'node:path';
import { json, save } from './files.mjs';
import { verifyPrepared } from './derive.mjs';

export function sourceRootError(previous, source) {
  if ((previous.originals?.length || previous.published?.length) && !previous.sourceRoot)
    return 'SOURCE_ROOT_UNVERIFIED';
  if (previous.sourceRoot && previous.sourceRoot !== source) return 'SOURCE_ROOT_CHANGED';
  return null;
}

// Compare with the last accepted local inventory, never with a simulated run.
export async function plan(root, previous, report, publishedItems = []) {
  const prior = new Map((previous.originals ?? []).map(f => [f.path, f.id]));
  const prepared = await json(join(root, 'prepared.json'), { items: [] });
  const ready = new Map(prepared.items.map(item => [item.id, item]));
  const publicPairs = new Set(publishedItems.filter(item => typeof item.src === 'string' && typeof item.thumb === 'string')
    .map(item => `${item.src}\u0000${item.thumb}`));
  const active = new Set();
  const totals = { added: 0, changed: 0, missing: 0, pending: 0, reusable: 0, skipped: 0 };
  const entries = [];
  for (const f of report.originals) {
    const old = prior.get(f.path);
    prior.delete(f.path);
    if (!old) totals.added++;
    else if (old !== f.id) totals.changed++;
    const entry = { id: f.id, path: f.path, status: f.skip || (f.duplicate ? 'duplicate' : 'pending') };
    if (entry.status === 'pending') {
      active.add(f.id);
      const item = ready.get(f.id);
      if (item) {
        try {
          await verifyPrepared(root, item, f);
          entry.status = 'reusable';
        } catch { /* Leave damaged objects pending for a manual sync. */ }
      }
      totals[entry.status]++;
    } else totals.skipped++;
    entries.push(entry);
  }
  totals.missing = prior.size;
  // Prepared files still referenced by the retained public catalog are not stale
  // merely because the configured source root now contains a different collection.
  const absent = prepared.items.filter(item => !active.has(item.id) && !publicPairs.has(`${item.src}\u0000${item.thumb}`))
    .map(item => item.id);
  return { dryRun: true, totals, entries, missingPaths: [...prior.keys()], absent,
    blocked: prior.size > 0 || absent.length > 0 || totals.changed > 0 };
}

export async function guardInventory(root, previous, report) {
  const current = new Map(report.originals.map(f => [f.path, f.id]));
  const missing = (previous.originals ?? []).filter(f => !current.has(f.path));
  const changed = (previous.originals ?? []).filter(f => current.has(f.path) && current.get(f.path) !== f.id);
  if (missing.length || changed.length) {
    await save(join(root,'reports','blocked.json'), { missing: missing.map(f => f.path), changed: changed.map(f => f.path) });
    throw Object.assign(Error(), { code: missing.length ? 'SOURCE_REMOVAL_BLOCKED' : 'SOURCE_CHANGE_BLOCKED' });
  }
}
