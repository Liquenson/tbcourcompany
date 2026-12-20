import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('Windows usa plan por defecto, no confirma R2 y respeta el bloqueo de la CLI', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'tbc-windows-'));
  const launcher = 'scripts/windows-media.sh';
  await mkdir(join(cwd, 'scripts'));
  await copyFile(launcher, join(cwd, launcher));
  // Simular Node sin acceso a la biblioteca, la CLI ni el Programador de tareas.
  await writeFile(join(cwd, 'node'), `#!/bin/bash
if [[ "$*" == "-p process.platform" ]]; then echo linux; else printf '%s\\n' "$@"; fi
`, { mode: 0o700 });
  const run = (...args) => spawnSync(args[0], args.slice(1), {
    cwd, env: { HOME: cwd, PATH: cwd + ':/usr/bin:/bin' }, encoding: 'utf8', timeout: 5000,
  });
  for (const mode of [[], ['plan'], ['publish'], ['scan'], ['sync'], ['compare']]) {
    const result = run('bash', launcher, ...mode);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `scripts/media/cli.mjs\n${mode[0] ?? 'plan'}\n`);
  }
  for (const args of [['--confirm-r2'], ['publish', '--confirm-r2'], ['plan', 'sync']]) {
    const invalid = run('bash', launcher, ...args);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
  }
  const busy = run('flock', '-n', '.', 'bash', launcher);
  assert.equal(busy.status, 75);
  assert.equal(busy.stdout, '');
});
