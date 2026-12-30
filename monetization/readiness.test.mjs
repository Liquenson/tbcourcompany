import test from 'node:test';
import assert from 'node:assert/strict';
import {readiness,reviewCatalog} from './readiness.mjs';
test('empty catalog',()=>assert.deepEqual(reviewCatalog([]),[]));
test('missing approval blocks',()=>assert.equal(readiness({id:'test'}).ready,false));
test('approval never enables publication or payments',()=>{const r={id:'test',rightsVerified:true,providerApproved:true,fiscalApproved:true,manualApproval:true};const [a,b]=reviewCatalog([r,r]);assert.equal(a.eligibleForManualReview,true);assert.equal(a.publish,false);assert.equal(a.payments,false);assert.equal(b.eligibleForManualReview,false);});
test('truthy strings rejected',()=>assert.equal(readiness({id:'test',rightsVerified:'true',providerApproved:true,fiscalApproved:true,manualApproval:true}).ready,false));
