import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { gallery, init, json, project, save, source, state } from './files.mjs';
import { scan } from './scan.mjs';
import { sync } from './derive.mjs';

process.umask(0o077);
const [mode, flag, ...rest] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8' }).trim();
if (git('branch','--show-current') !== 'agentes-tbcweb' ||
    git('remote','get-url','origin') !== 'https://github.com/Liquenson/tbcourcompany.git')
  throw Error('Se requiere agentes-tbcweb de Liquenson/tbcourcompany');
if (!['scan','sync','compare','publish'].includes(mode) || rest.length || (flag && flag !== (mode === 'publish' ? '--confirm-r2' : '--full')))
  throw Error('Modo o parámetro desconocido');
await init();
const result = { mode, start: new Date(), status: 'failed' };
try {
  if (mode === 'publish' && !(await json(join(state, 'approved.json'), [])).length)
    throw Object.assign(Error(), { code: 'MISSING_APPROVALS' });
  const index = join(state, 'inventory.json');
  const previous = flag === '--full' || mode === 'publish' ? {} : await json(index, {});
  const report = await scan(source, gallery, previous);
  await save(index, report);
  Object.assign(result, {
    originals: report.originals.length, legacy: report.published.length,
    duplicates: report.originals.filter(f => f.duplicate).length,
    skipped: report.originals.filter(f => f.skip).length,
    unmatched: report.matches.filter(m => !m.candidates.length).length, legacyOnly: report.legacyOnly.length,
  });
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
  result.status = 'ok';
} catch (error) {
  result.error = error.code ?? error.name;
  // Do not copy raw process arguments, private paths or SDK messages into the console.
  result.stage = error.stack?.split('\n').find(l => l.includes('at ') && l.includes('/scripts/media/'))?.trim();
  console.error('Operación interrumpida', result.error);
  process.exitCode = 1;
} finally {
  result.end = new Date();
  await save(join(state, 'reports', Date.now() + '-' + randomUUID() + '.json'), result);
  console.log(result);
}
