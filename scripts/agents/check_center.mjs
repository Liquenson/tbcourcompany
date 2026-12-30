// Integration test. Optional --controls runs an SEO task and briefly pauses Negocio.
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {devices} from 'playwright';
import {launchBrowser} from '../compat/browser.mjs';
import {configuration} from '../plug/library.mjs';
const credentials=JSON.parse(await readFile('.tbc-media/agents/operator.json'));
const config=await configuration();
const auth=(user,password)=>({Authorization:'Basic '+Buffer.from(user+':'+password).toString('base64')});
const admin=auth(credentials.user,credentials.password);
const reader=auth('tbc',config.password);
const origin='http://127.0.0.1:14786';
const child=spawn(process.execPath,['scripts/social/control-center.mjs'],{env:{...process.env,TBC_PORT:'14786'}});
const url=origin+'/agents';
async function form(target){
  const html=await (await fetch(url+'/manage',{headers:admin})).text();
  const part=html.split('<form ').find(s=>s.split('</form>')[0].includes('name="target" value="'+target+'"'));
  assert(part);
  return new URLSearchParams([...part.split('</form>')[0].matchAll(/<input type="hidden" name="(\w+)" value="([^"]+)"/g)].map(m=>m.slice(1)));
}
async function post(p,action,headers=admin,from=origin){
  const params=new URLSearchParams(p);
  params.set('action',action);
  return (await fetch(url+'/control',{method:'POST',redirect:'manual',body:params.toString(),
    headers:{...headers,Origin:from,'Content-Type':'application/x-www-form-urlencoded'}})).status;
}
try{
  await wait(800);
  assert.equal(child.exitCode,null);
  assert.equal((await fetch(url)).status,401);
  assert.equal((await fetch(url+'/manage',{headers:reader})).status,401);
  const html=await (await fetch(url,{headers:reader})).text();
  assert.equal(html.match(/<article /g)?.length,32);
  assert(!html.includes('<form') && !html.includes(credentials.password) && !html.includes(config.source));
  const params=await form('a26');
  assert.equal(await post(params,'run',reader),403);
  assert.equal(await post(params,'run',admin,'https://example.invalid'),403);
  assert.equal(await post(params,'exec'),403);
  assert.equal(await post({...Object.fromEntries(params),target:'a30'},'run'),403);
  assert.equal(await post({...Object.fromEntries(params),csrf:'invalid'},'run'),403);
  assert.equal((await fetch(url+'/control',{headers:admin})).status,405);
  if(process.argv.includes('--controls')){
    const db=new DatabaseSync('.tbc-media/agents/queue.db',{readOnly:true});
    const rows=()=>db.prepare("SELECT mode FROM agents WHERE dept='Negocio'").all();
    assert(rows().every(r=>r.mode==='activo'));
    assert.equal(db.prepare("SELECT count(*) n FROM tasks WHERE agent BETWEEN 25 AND 28 AND state IN ('queued','running')").get().n,0);
    const dept=await form('dNegocio');
    assert.equal(await post(dept,'pause'),303);
    try{
      assert(rows().every(r=>r.mode==='pausado'));
      assert.equal(await post(dept,'resume'),403);
    }finally{assert.equal(await post(await form('dNegocio'),'resume'),303);}
    assert(rows().every(r=>r.mode==='activo'));
    assert.equal(await post(await form('a26'),'stop'),303);
    try{assert.equal(db.prepare('SELECT mode FROM agents WHERE id=26').get().mode,'detenido');}
    finally{assert.equal(await post(await form('a26'),'start'),303);}
    assert.equal(await post(await form('a26'),'run'),303);
    db.close();
    console.log('OK · control y rechazo de reutilización');
  }
  const browser=await launchBrowser();
  try{
    for(const device of ['Desktop Chrome','iPhone 13','iPhone 13 landscape']){
      const page=await browser.newPage({...devices[device],httpCredentials:{username:'operator',password:credentials.password}});
      await page.goto(url+'/manage');
      assert.equal(await page.locator('article').count(),32);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        [...document.querySelectorAll('button')].every(b=>b.offsetHeight>=44)));
      await page.locator('summary').first().click();
      assert.equal(await page.locator('details[open]').count(),1);
      console.log('OK',device);
      await page.close();
    }
  }finally{await browser.close();}
}finally{child.kill();}
