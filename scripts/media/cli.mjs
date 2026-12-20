import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { gallery, init, json, project, save, source, state } from './files.mjs';
import { scan } from './scan.mjs';
import { guardInventory, plan } from './plan.mjs';
import { sync } from './derive.mjs';

process.umask(0o077);
const [mode, flag, ...rest] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8' }).trim();
if (git('branch','--show-current') !== 'agentes-tbcweb' ||
    git('remote','get-url','origin') !== 'https://github.com/Liquenson/tbcourcompany.git')
  throw Error('Se requiere agentes-tbcweb de Liquenson/tbcourcompany');
if (!['plan','scan','sync','compare','publish'].includes(mode) || rest.length || (flag && flag !== (mode === 'publish' ? '--confirm-r2' : '--full')))
  throw Error('Modo o parámetro desconocido');
await init();
const result = { mode, start: new Date(), status: 'failed' };
try {
  if (mode === 'publish' && !(await json(join(state, 'approved.json'), [])).length)
    throw Object.assign(Error(), { code: 'MISSING_APPROVALS' });
  const index = join(state, 'inventory.json');
  const previous = await json(index, {});
  const full = flag === '--full' || mode === 'publish';
  const report = await scan(source, gallery, full ? {} : previous);
  Object.assign(result, {
    originals: report.originals.length, legacy: report.published.length,
    duplicates: report.originals.filter(f => f.duplicate).length,
    skipped: report.originals.filter(f => f.skip).length,
    unmatched: report.matches.filter(m => !m.candidates.length).length, legacyOnly: report.legacyOnly.length,
  });
  if (mode === 'plan') {
    const preview = await plan(state, previous, report);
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
  if (mode === 'sync' || mode === 'publish') Object.assign(result, await sync(source, state, report));
  if (mode === 'publish') {
    const { publish } = await import('./publish.mjs');
    Object.assign(result, await publish(state, report, flag === '--confirm-r2'));
  }
  if (mode !== 'plan') {
    if (previous.originals && JSON.stringify(previous) !== JSON.stringify(report))
      await save(join(state, 'reports', randomUUID() + '-inventory.json'), previous);
    await save(index, report);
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
  await save(join(state, 'reports', mode === 'plan' && !result.error ? 'last-plan.json' : Date.now() + '-' + randomUUID() + '.json'), result);
  console.log(result);
}
