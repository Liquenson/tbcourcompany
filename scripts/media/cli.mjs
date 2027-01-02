import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { gallery, init, json, project, save, source, state } from './files.mjs';
import { scan } from './scan.mjs';
import { guardInventory, plan, sourceRootError } from './plan.mjs';
import { sync } from './derive.mjs';
import { origin, projectBatch, schedule } from './pages.mjs';

process.umask(0o077);
const [mode, flag, ...rest] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8' }).trim();
if (!['agentes-tbcweb','tbc-plug-and-publish','tbc-cms-dinamico','tbc-free-media-infrastructure-2027'].includes(git('branch','--show-current')) ||
    git('remote','get-url','origin') !== origin)
  throw Error('Se requiere una rama autorizada de Liquenson/tbcourcompany');
if (!['plan','scan','sync','compare','publish','auto'].includes(mode) || rest.length || (flag && flag !== '--full'))
  throw Error('Modo o parámetro desconocido');
await init();
const result = { mode, start: new Date(), status: 'failed' };
try {
  if (mode === 'publish' && !(await json(join(state, 'approved.json'), [])).length)
    throw Object.assign(Error(), { code: 'MISSING_APPROVALS' });
  const index = join(state, 'inventory.json');
  const previous = await json(index, {});
  const rootError = sourceRootError(previous, source);
  if (rootError) throw Object.assign(Error(), { code: rootError });
  // Un permiso vencido bloquea el envío, pero no la preparación privada.
  let queue, permissionError;
  if (mode === 'auto') {
    try { queue = await schedule(state); }
    catch (error) { permissionError = error; }
  }
  const full = flag === '--full' || mode === 'publish' || queue?.status === 'ready';
  const report = await scan(source, gallery, full ? {} : previous);
  report.sourceRoot = source;
  Object.assign(result, {
    originals: report.originals.length, legacy: report.published.length,
    duplicates: report.originals.filter(f => f.duplicate).length,
    skipped: report.originals.filter(f => f.skip).length,
    unmatched: report.matches.filter(m => !m.candidates.length).length, legacyOnly: report.legacyOnly.length,
  });
  if (mode === 'plan') {
    const publicCatalog = await json(join(project,'public/media/catalog.json'),{items:[]});
    if (!Array.isArray(publicCatalog.items)) throw Object.assign(Error(),{code:'PUBLIC_CATALOG_INVALID'});
    const preview = await plan(state, previous, report, publicCatalog.items);
    await save(join(state, 'reports', 'plan.json'), preview);
    Object.assign(result, preview.totals, { dryRun: true, blocked: preview.blocked });
    if (preview.blocked) throw Object.assign(Error(), { code: 'REVIEW_REQUIRED' });
  } else {
    await guardInventory(state, previous, report);
  }
  if (mode === 'compare') {
    const { compare } = await import('./compare.mjs');
    const comparisons = await compare(source, gallery, report);
    await save(join(state, 'comparisons.json'), comparisons);
    result.similar = comparisons.filter(c => c.similar).length;
  }
  if (['sync','publish','auto'].includes(mode))
    Object.assign(result, await sync(source, state, report));
  if (mode !== 'plan' && JSON.stringify(previous) !== JSON.stringify(report)) {
    if (previous.originals)
      await save(join(state, 'reports', randomUUID() + '-inventory.json'), previous);
    await save(index, report);
  }
  if (permissionError) throw permissionError;
  if (queue) result.publication = queue.status;
  if (mode === 'publish' || queue?.status === 'ready') {
    const batch = await projectBatch(state, join(project, 'public','media'), report, queue);
    Object.assign(result, { approved:batch.catalog.items.length, objects:batch.additions.length,
      bytes:batch.bytes, changed:batch.changed, dryRun:mode === 'publish' });
    if (queue) {
      const { deliver } = await import('./pages-git.mjs');
      Object.assign(result, await deliver(project, state, report, batch, queue));
    }
  }
  result.status = 'ok';
} catch (error) {
  const code = error.code ?? error.name;
  result.error = /^[a-zA-Z0-9_]{1,60}$/.test(code) ? code : 'FAILED';
  result.stage = error.stack?.match(/\/scripts\/media\/([a-z-]+\.mjs:\d+:\d+)/)?.[1];
  console.error('Operación interrumpida', result.error);
  process.exitCode = 1;
} finally {
  result.end = new Date();
  const regular = ['plan','auto'].includes(mode) && !result.error;
  if (regular) await save(join(state, 'reports', 'last-' + mode + '.json'), result);
  if (!regular || result.commit || result.prepared > result.reused)
    await save(join(state, 'reports', Date.now() + '-' + randomUUID() + '.json'), result);
  console.log(result);
}
