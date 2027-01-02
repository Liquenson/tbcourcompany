import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const workerDir = join(project, 'workers/tbcourcompany-media');
const check = spawnSync(process.execPath, [join(project, 'scripts/media/worker-assets-check.mjs'),
  join(workerDir, 'public'), '--production'], { cwd: project, env: process.env, stdio: 'inherit' });
if (check.error || check.status !== 0) process.exit(check.status || 1);
const deploy = spawnSync('wrangler', ['deploy'], { cwd: workerDir, env: process.env, stdio: 'inherit' });
if (deploy.error) throw deploy.error;
process.exit(deploy.status ?? 1);
