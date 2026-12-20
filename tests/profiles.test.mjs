import assert from 'node:assert/strict';
import test from 'node:test';
import { cp, mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { profiles } from '../scripts/profiles.mjs';

test('los 16 perfiles están enlazados, diferenciados y tienen procedimientos', async () => {
  const list = await profiles(process.cwd());
  assert.equal(list.length,16);
  assert.ok(list.includes('Master Orchestrator Agent'));
  const tmp = await mkdtemp(join(tmpdir(),'tbc-profiles-'));
  await cp('AGENTS.md',join(tmp,'AGENTS.md'));
  await cp('.agents',join(tmp,'.agents'), { recursive:true });
  await writeFile(join(tmp,'.agents','analytics.md'),'# Analytics Agent');
  await assert.rejects(profiles(tmp),/analytics/);
});
