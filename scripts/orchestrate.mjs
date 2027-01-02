import { execFileSync, spawnSync } from 'node:child_process';
import { profiles } from './profiles.mjs';
import { join } from 'node:path';
import { init, save, state } from './media/files.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const branch = git('branch', '--show-current');
const args = process.argv.slice(2);
if (args.length > 1 || args.some(arg => arg !== '--media')) throw Error('Se admite --media');
if (!['agentes-tbcweb','tbc-plug-and-publish','tbc-free-media-infrastructure-2027'].includes(branch) ||
    git('remote','get-url','origin') !== 'https://github.com/Liquenson/tbcourcompany.git')
  throw Error('Revisar rama o remoto');
await init();
const report = { branch, head: git('rev-parse','HEAD'), dirty: !!git('status','--porcelain'), start: new Date(), checks: [] };
report.profiles = await profiles(process.cwd());
console.log('Perfiles de instrucciones comprobados', report.profiles.length);

const checks = [
  ['DevOps & Cloud', 'run', 'pages:history'],
  ['Security', 'audit'],
  ['Frontend Engineering', 'run', 'check'],
  ['QA & Testing', 'test'],
  ['UX/UI Design · Performance', 'run', 'test:browser'],
];
if (args.includes('--media')) checks.push(['Media Asset Management', 'run', 'media:plan'],
  ['Photography · Video Production', 'run', 'media:sync']);
for (const [area, ...command] of checks) {
  if (git('branch','--show-current') !== branch || git('rev-parse','HEAD') !== report.head)
    throw Error('Cambió la rama o HEAD durante la validación');
  if (command[1] === 'media:sync' && !report.checks.at(-1).ok) {
    report.checks.push({ area, command: 'npm run media:sync', ok:false, skipped:true });
    continue;
  }
  const start = Date.now();
  const result = spawnSync(process.execPath, [process.env.npm_execpath, ...command],
    { stdio: 'inherit', env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' } });
  report.checks.push({ area, command: 'npm ' + command.join(' '), ms: Date.now() - start, ok: result.status === 0 });
  if (result.status !== 0) process.exitCode = 1;
}
report.end = new Date();
await save(join(state, 'reports', 'checks-' + Date.now() + '.json'), report);
console.table(report.checks);
