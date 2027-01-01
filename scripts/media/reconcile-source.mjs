import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { lstat } from 'node:fs/promises';
import { gallery, init, json, project, save, source, state } from './files.mjs';
import { scan } from './scan.mjs';

if (process.argv.length !== 3 || process.argv[2] !== '--adopt-configured-root')
  throw Error('Se requiere --adopt-configured-root explícito');
const git = (...args) => execFileSync('git', args, { cwd:project, encoding:'utf8' }).trim();
if (git('branch','--show-current') !== 'tbc-plug-and-publish' ||
    git('remote','get-url','origin') !== 'https://github.com/Liquenson/tbcourcompany.git')
  throw Error('Checkout no autorizado');

await init();
const index = join(state,'inventory.json');
const previous = await json(index,{});
if (!previous.originals?.length && !previous.published?.length)
  throw Error('No hay inventario previo que reconciliar');
if (previous.sourceRoot === source) throw Error('La raíz ya está reconciliada');
const before = await lstat(index);
if (!before.isFile() || before.isSymbolicLink() || before.mode & 0o077)
  throw Error('El inventario previo no es privado y regular');

// Read-only full reconciliation. It never writes to the source, public catalog, or derivatives.
const current = await scan(source,gallery,{});
current.sourceRoot = source;
const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
const archive = join(state,'reports',`source-transition-${stamp}-${randomUUID()}.json`);
await save(archive,{transition:'explicit-source-root-adoption',from:previous.sourceRoot||'unrecorded',to:source,
  preservedInventory:previous});
const archived = await json(archive);
if (!archived.preservedInventory || archived.preservedInventory.originals?.length !== previous.originals?.length ||
    archived.preservedInventory.published?.length !== previous.published?.length)
  throw Error('No se pudo verificar el respaldo del inventario previo');
await save(index,current);
const verified = await json(index);
if (verified.sourceRoot !== source || verified.originals?.length !== current.originals.length)
  throw Error('No se pudo verificar el inventario reconciliado');
console.log(JSON.stringify({ok:true,previousInventoryArchived:true,sourceRootAdopted:true,
  candidates:current.originals.length,duplicates:current.originals.filter(x=>x.duplicate).length,
  auxiliary:current.originals.filter(x=>x.skip==='auxiliary').length,
  review:current.originals.filter(x=>x.scanIssue==='invalid-media').length}));
