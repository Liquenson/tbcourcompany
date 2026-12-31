import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcile, requireWebRights } from '../scripts/dam/inventory.mjs';
const id='a'.repeat(64), source={id,type:'photo',width:100,height:200,orientation:'vertical'};
test('new inventory is private and blocked for publication',()=>{const assets=reconcile({originals:[source]});assert.equal(assets[0].visibility,'private');assert.throws(()=>requireWebRights(assets,[{id}]))});
test('all duplicate sources blocked even if first is not flagged',()=>{const assets=reconcile({originals:[source,{...source,duplicate:true}]});assert.equal(assets.length,1);assert.equal(assets[0].sourceCount,2);assert.equal(assets[0].blocked,true);assert.throws(()=>requireWebRights(assets,[{id}]))});
test('preserves metadata but blocks skipped sources',()=>{const old=reconcile({originals:[source]});old[0].tags=['nature'];old[0].status='approved';old[0].visibility='public';const [a]=reconcile({originals:[{...source,skip:'review'}]},old);assert.deepEqual(a.tags,['nature']);assert.equal(a.visibility,'private');assert.equal(a.blocked,true)});
test('RAW remains blocked until its prepared derivative has a matching owner approval',()=>{const raw={...source,skip:'raw'};assert.equal(reconcile({originals:[raw]})[0].blocked,true);const [approved]=reconcile({originals:[raw]},[],[{id}]);assert.equal(approved.blocked,false)});
