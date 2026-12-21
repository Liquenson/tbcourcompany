import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, stat, symlink, writeFile } from 'node:fs/promises';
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
  for (const mode of [[], ['plan'], ['auto'], ['publish'], ['scan'], ['sync'], ['compare']]) {
    const result = run('bash', launcher, ...mode);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `scripts/media/cli.mjs\n${mode[0] ?? 'plan'}\n`);
  }
  for (const args of [['--confirm-r2'], ['auto', '--confirm-r2'], ['publish', '--confirm-r2'], ['plan', 'sync']]) {
    const invalid = run('bash', launcher, ...args);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
  }
  const busy = run('flock', '-n', '.', 'bash', launcher, 'auto');
  assert.equal(busy.status, 75);
  assert.equal(busy.stdout, '');
});

test('el cambio de acción conserva un XML privado y se bloquea ante conflicto o destino enlazado', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'tbc-schedule-'));
  const launcher = 'scripts/windows-schedule.sh';
  const state = join(cwd, '.tbc-media');
  const reports = join(state, 'reports');
  await mkdir(join(cwd, 'scripts'));
  await mkdir(state, { mode: 0o700 });
  const script = await readFile(launcher, 'utf8');
  // La copia solo puede ejecutar los sustitutos locales de Git y PowerShell.
  await writeFile(join(cwd, launcher), script.replace(/(\[\[ "\$\(pwd -P\)" == )\/[^ ]+/, '$1' + cwd));
  await writeFile(join(cwd, 'git'), `#!/bin/bash
case "$1" in
  branch) echo agentes-tbcweb ;;
  remote) echo https://github.com/Liquenson/tbcourcompany.git ;;
  check-ignore) exit 0 ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 });
  const xml = Buffer.from('\uFEFF<Task/>', 'utf16le');
  const digest = createHash('sha256').update(xml).digest('hex');
  await writeFile(join(cwd, 'powershell.exe'), `#!/bin/bash
case "$4" in
  *"mode='snapshot'"*) echo '${xml.toString('base64')}' ;;
  *"expected='${digest}'"*) printf '%.14s' "$4" ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 });
  const run = (...args) => spawnSync(args[0], args.slice(1), {
    cwd, env: { HOME: cwd, PATH: cwd + ':/usr/bin:/bin' }, encoding: 'utf8', timeout: 5000,
  });
  assert.equal(run('flock', '-n', '.', 'bash', launcher, 'auto').status, 75);
  assert.equal(run('bash', launcher, 'auto', '--confirm-r2').status, 2);
  assert.equal(run('bash', launcher, 'publish').status, 2);
  await mkdir(reports, { mode: 0o700 });
  for (const action of ['auto', 'plan']) {
    const result = run('bash', launcher, action);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(`mode='${action}'`));
  }
  const backups = await readdir(reports);
  assert.equal(backups.length, 2);
  for (const name of backups) {
    const backup = join(reports, name);
    assert.equal((await stat(backup)).mode & 0o777, 0o600);
    assert.deepEqual(await readFile(backup), xml);
  }
  const other = await mkdtemp(join(tmpdir(), 'tbc-linked-'));
  await mkdir(join(other, 'scripts'));
  await writeFile(join(other, launcher), (await readFile(join(cwd, launcher), 'utf8')).replace(cwd, other));
  await symlink(state, join(other, '.tbc-media'));
  assert.notEqual(run('bash', join(other, launcher), 'auto').status, 0);
  assert.deepEqual(await readdir(reports), backups);
});
