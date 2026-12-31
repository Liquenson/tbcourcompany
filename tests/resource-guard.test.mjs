import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const code = `import json,sys
sys.path.insert(0,'scripts/agents')
from operations import evaluate_pressure
data=json.load(sys.stdin)
print(evaluate_pressure(data['stats'],data.get('previous','')))`;

function pressure(overrides={},previous=''){
  const stats={ram:4700,swap:3730,total:4095,disk:300000,temp:60,
    psiMemSome:0,psiMemFull:0,psiIoSome:0,psiIoFull:0,swapInMiBs:0,swapOutMiBs:0,...overrides};
  const result=spawnSync('python3',['-B','-c',code],{input:JSON.stringify({stats,previous}),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  return result.stdout.trim();
}

test('high historical swap alone does not pause work when RAM, PSI and swap activity are healthy',()=>{
  assert.equal(pressure(),'');
});

test('real low available RAM and high swap percentage engage the guard',()=>{
  assert.match(pressure({ram:1200}),/RAM/);
  assert.match(pressure({ram:1200}),/swap/);
});

test('memory PSI and sustained swap traffic independently engage the guard',()=>{
  assert.match(pressure({swap:3000,psiMemSome:5.1}),/PSI memoria/);
  assert.match(pressure({swap:3000,swapOutMiBs:16.1}),/swap/);
});

test('RAM and memory PSI use lower clear thresholds to avoid boundary oscillation',()=>{
  assert.match(pressure({ram:1800},'RAM'),/RAM/);
  assert.equal(pressure({ram:2100},'RAM'),'');
  assert.match(pressure({psiMemSome:3},'PSI memoria'),/PSI memoria/);
  assert.equal(pressure({psiMemSome:1},'PSI memoria'),'');
});

test('swap pressure keeps a 5 point release hysteresis but clears stale occupancy',()=>{
  assert.match(pressure({swap:3520,ram:2300},'swap'),/swap/);
  assert.match(pressure({swap:3000,swapOutMiBs:16.1},'swap'),/swap/);
  assert.equal(pressure({swap:3730,ram:4700},'swap'),'');
});

test('temperature and disk safeguards retain separate hysteresis',()=>{
  assert.match(pressure({temp:85}),/temperatura/);
  assert.match(pressure({temp:86}),/temperatura/);
  assert.match(pressure({temp:81},'temperatura'),/temperatura/);
  assert.equal(pressure({temp:78},'temperatura'),'');
  assert.match(pressure({disk:5000}),/disco/);
  assert.match(pressure({disk:7000},'disco'),/disco/);
  assert.equal(pressure({disk:9000},'disco'),'');
});
