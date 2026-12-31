import test from 'node:test';
import assert from 'node:assert/strict';
import { createWatermarkedApproval } from '../scripts/media/watermarked.mjs';

const source='a'.repeat(64), output='b'.repeat(64), thumb='c'.repeat(64);
function fixture() {
  const prepared={version:1,items:[{id:source,type:'photo',orientation:'vertical',src:'objects/d.webp',thumb:'objects/e.webp',width:100,height:200}]};
  const declaration={scope:'web-only',commercialLicensing:'not granted by this website publication declaration',items:[
    {sourceSha256:source,channel:'web',editorial:'approved',rights:'approved-by-owner-declaration',externalEvidence:null,commercialLicensing:false},
  ]};
  const dam=[{sha256:source,blocked:false,sourceCount:1,status:'approved',visibility:'public',rights:{sha256:source,channels:['web'],commercial:false}}];
  const orders=[{sha:source,privateExport:true,brand:'TBC Our Company',artist:'Cheo Smoke',instagram:'@cheosmoke'}];
  const outputs=[{id:source,type:'photo',orientation:'vertical',src:`objects/${output}.webp`,thumb:`objects/${thumb}.webp`,width:100,height:200}];
  return {prepared,declaration,dam,orders,outputs};
}

test('joins a per-SHA owner declaration, web-only DAM rights, watermark order and safe derivatives',()=>{
  const batch=createWatermarkedApproval(...Object.values(fixture()));
  assert.equal(batch.prepared.items.length,1);
  assert.deepEqual(batch.approved,[{id:source,title:'Fotografía vertical 01',src:`objects/${output}.webp`,thumb:`objects/${thumb}.webp`}]);
});

test('blocks absent, commercial or externally unverified authorization mismatches',()=>{
  const data=fixture();
  data.declaration.items[0].commercialLicensing=true;
  assert.throws(()=>createWatermarkedApproval(...Object.values(data)),{code:'OWNER_DECLARATION_BLOCKED'});
  data.declaration.items[0].commercialLicensing=false;
  data.dam[0].rights.commercial=true;
  assert.throws(()=>createWatermarkedApproval(...Object.values(data)),{code:'DAM_RIGHTS_BLOCKED'});
});

test('blocks repeated derivative bytes instead of publishing duplicate appearances',()=>{
  const data=fixture();
  data.prepared.items.push({...data.prepared.items[0],id:'d'.repeat(64)});
  data.declaration.items.push({...data.declaration.items[0],sourceSha256:'d'.repeat(64)});
  data.dam.push({...data.dam[0],sha256:'d'.repeat(64),rights:{...data.dam[0].rights,sha256:'d'.repeat(64)}});
  data.orders.push({...data.orders[0],sha:'d'.repeat(64)});
  data.outputs.push({...data.outputs[0],id:'d'.repeat(64)});
  assert.throws(()=>createWatermarkedApproval(...Object.values(data)),{code:'DUPLICATE_DERIVATIVE'});
});
