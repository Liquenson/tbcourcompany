import { join } from 'node:path';
import { init, json, save, source, state, gallery } from './files.mjs';
import { scan } from './scan.mjs';
import { sync } from './derive.mjs';
import { guardInventory, sourceRootError } from './plan.mjs';

process.umask(0o077);
const args=process.argv.slice(2);
let batch=4,full=false;
for(let i=0;i<args.length;i++){
  if(args[i]==='--full')full=true;
  else if(args[i]==='--batch'&&/^\d+$/.test(args[i+1]??'')){batch=Number(args[++i]);}
  else throw Error('Parámetro no válido');
}
if(!Number.isSafeInteger(batch)||batch<1||batch>8)throw Error('Lote fotográfico fuera de rango');
await init();
const inventoryPath=join(state,'inventory.json');
const previous=await json(inventoryPath,{});
const rootError=sourceRootError(previous,source);
if(rootError)throw Object.assign(Error(rootError),{code:rootError});
const report=await scan(source,gallery,full?{}:previous);
report.sourceRoot=source;
await guardInventory(state,previous,report);
// Persist the complete inventory before any conversion so an interruption can resume.
await save(inventoryPath,report);
const photos=report.originals.filter(file=>file.type==='photo');
const previousPrepared=await json(join(state,'prepared.json'),{version:1,items:[]});
const ready=new Set(previousPrepared.items.filter(item=>item.type==='photo').map(item=>item.id));
const pending=photos.filter(file=>!file.skip&&!file.duplicate&&!ready.has(file.id));
const result=await sync(source,state,{...report,originals:photos},console.log,{types:['photo'],batchLimit:batch});
const checkpoint={at:new Date().toISOString(),sourceFiles:photos.length,
  uniqueValid:photos.filter(file=>!file.skip&&!file.duplicate).length,
  skipped:photos.filter(file=>!!file.skip).length,duplicates:photos.filter(file=>file.duplicate).length,
  pendingBefore:pending.length,prepared:result.prepared,reused:result.reused,generated:result.generated??0,
  formats:Object.fromEntries([...new Set(photos.map(file=>file.format??'invalid'))]
    .map(format=>[format,photos.filter(file=>(file.format??'invalid')===format).length]))};
await save(join(state,'reports','last-photo-batch.json'),checkpoint);
console.log(checkpoint);
