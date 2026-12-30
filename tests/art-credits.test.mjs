import test from 'node:test';
import assert from 'node:assert/strict';
import { artisticCredit, webDraft, copyrightCard } from '../scripts/copyright/credits.mjs';
import { socialDraft } from '../scripts/social/planner.mjs';
import { publicationPlan } from '../scripts/dam/catalog.mjs';
import identity from '../scripts/plug/identity.json' with {type:'json'};

test('artistic attribution is presentation only',()=>{
  const credit=artisticCredit(identity);
  assert.equal(credit.text,'© TBC Our Company · @cheosmoke');
  assert.equal(credit.profile,'https://www.instagram.com/cheosmoke/');
  assert.ok(webDraft(identity).includes(credit.profile));
  assert.ok(socialDraft(identity).includes(credit.text));
  assert.ok(copyrightCard(identity).includes('Sin verificar'));
  assert.equal(publicationPlan([identity],'web')[0].allowed,false);
});
test('rejects external destinations and escapes text',()=>{
  for(const instagram of ['//example.org','@evil/path','@x" onclick="x','@..'])
    assert.throws(()=>artisticCredit({...identity,instagram}));
  assert(!webDraft({...identity,brand:'<script>'},'<img>').includes('<script>'));
  assert.ok(webDraft(identity,'<img>').includes('&lt;img&gt;'));
});
