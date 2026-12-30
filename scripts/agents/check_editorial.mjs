// Read-only integration verification of one completed batch. Uses no synthetic requests.
import { readFile, lstat } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { state } from '../media/files.mjs';
import { runEditorial } from './editorial.mjs';

for(const id of [0,13,29,'12','../config.json']) await assert.rejects(runEditorial(id));
const db=new DatabaseSync(join(state,'plug','catalog.db'),{readOnly:true});
const {n}=db.prepare('SELECT count(DISTINCT sha) AS n FROM files WHERE present').get();
const restricted=db.prepare("SELECT DISTINCT sha FROM files WHERE present AND (duplicate OR rights!='approved' OR editorial!='approved' OR visibility!='public')").all();
db.close();
const held=new Set(restricted.map(r=>r.sha));
assert(n>0);
const reports={};
for(const id of [12,...Array.from({length:15},(_,i)=>14+i)]){
  const file=join(state,'agents','editorial-'+id+'.json');
  const info=await lstat(file);
  assert(info.isFile() && info.nlink===1 && !(info.mode&0o077));
  const result=JSON.parse(await readFile(file,'utf8'));
  assert.equal(result.id,id);
  assert(result.summary.length>0);
  assert(!JSON.stringify(result).includes(state));
  if(id>=17&&id<=24) assert(result.blocked);
  reports[id]=result;
}
assert.equal(reports[12].checks.length,n);
assert.equal(reports[14].sheets.length,n);
assert.equal(Object.keys(reports[15].matrix).length,8);
for(const rows of Object.values(reports[15].matrix)){
  assert.equal(rows.length,n);
  assert(rows.filter(r=>held.has(r.sha256)).every(r=>!r.eligible && r.reasons.length>0));
}
assert.equal(reports[16].schedule.length,7);
assert(!reports[17].drafts.some(r=>held.has(r.sha256)));
const channels=new Set();
for(let i=18;i<=24;i++){
  const {analysis,draft}=reports[i];
  assert.equal(draft.approval,'pending');
  assert(!draft.assets.some(id=>held.has(id)));
  assert(analysis.every(r=>r.retainedPercent>=0 && r.retainedPercent<=100));
  channels.add(draft.channel);
}
assert.equal(channels.size,7);
assert.equal(reports[25].approval,'pending');
assert.deepEqual(reports[25].media,[]);
assert.equal(reports[26].pages.length,2);
assert(reports[27].metrics?.scans>0 || reports[27].blocked);
assert.equal(reports[28].payments,false);
assert.equal(reports[28].preparation.length,n);
assert(reports[28].preparation.every(item=>!item.publish&&!item.payments));
console.log('OK · 16 informes privados ·',n,'SHA ·',channels.size,'canales · sin envíos ni pagos');
