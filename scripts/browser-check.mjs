import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

function run(args, extra = {}) {
  const { status, error } = spawnSync(process.execPath, args, {
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', ...extra }, stdio: 'inherit',
  });
  if (error || status !== 0) throw error ?? Error('Fallo en ' + args[0]);
}

const libs = join(homedir(), '.cache/ms-playwright/tbc-libs');
const build = [process.env.npm_execpath, 'run', 'build'];
const browserEnv = existsSync(libs)
  ? { LD_LIBRARY_PATH: [process.env.LD_LIBRARY_PATH, libs].filter(Boolean).join(':') } : {};
try {
  run(build, { PUBLIC_MEDIA_CATALOG_URL: 'http://127.0.0.1:4891/catalog.json' });
  for (const file of ['tests/browser.mjs', 'tests/live-catalog.mjs']) run([file], browserEnv);
} finally {
  // Do not leave a build pointing to the fixture endpoint.
  run(build);
}
run(['tests/static-site.mjs'], browserEnv);
