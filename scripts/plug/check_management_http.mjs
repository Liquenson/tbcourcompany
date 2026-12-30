import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as wait} from 'node:timers/promises';
import {devices} from 'playwright';
import {launchBrowser} from '../compat/browser.mjs';

const port=14787, origin=`http://127.0.0.1:${port}`;
const operator=JSON.parse(await readFile('.tbc-media/agents/operator.json','utf8'));
const config=JSON.parse(await readFile('.tbc-media/plug/config.json','utf8'));
const auth=(user,password)=>'Basic '+Buffer.from(`${user}:${password}`).toString('base64');
const admin={Authorization:auth('operator',operator.password)};
const reader={Authorization:auth('tbc',config.password)};
const db=new DatabaseSync('.tbc-media/plug/catalog.db',{readOnly:true});
const initial={revision:db.prepare('SELECT revision FROM management_control').get().revision,
  states:db.prepare('SELECT state,count(*) n FROM managed GROUP BY state ORDER BY state').all(),
  logs:db.prepare('SELECT count(*) n FROM management_log').get().n};
db.close();
const child=spawn(process.execPath,['scripts/social/control-center.mjs'],{
  env:{...process.env,TBC_PORT:String(port)},stdio:'ignore'
});
try{
  await wait(500);
  assert.equal(child.exitCode,null);
  assert.equal((await fetch(origin+'/library/manage')).status,401);
  assert.equal((await fetch(origin+'/library/manage',{headers:reader})).status,403);
  assert.equal((await fetch(origin+'/library/manage',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({action:'trash',ids:[],csrf:'invalid'})})).status,401);
  const response=await fetch(origin+'/library/manage',{headers:admin});
  assert.equal(response.status,200);
  const html=await response.text();
  assert.equal((html.match(/<li data-state=/g)||[]).length,25);
  assert.match(html,/Excluir de publicación/);
  assert.match(html,/Eliminar definitivamente/);
  assert.match(html,/#C9AA8B/);
  const csrf=html.match(/id="csrf" type="hidden" value="([^"]+)"/)?.[1];
  assert(csrf);
  const denied=await fetch(origin+'/library/manage',{method:'POST',headers:{...admin,
    Origin:'https://example.invalid','Content-Type':'application/json'},
    body:JSON.stringify({action:'exec',ids:[],csrf})});
  assert.equal(denied.status,403);
  const deniedCsrf=await fetch(origin+'/library/manage',{method:'POST',headers:{...admin,
    Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({action:'trash',ids:[],csrf:'invalid'})});
  assert.equal(deniedCsrf.status,403);
  const lockDb=new DatabaseSync('.tbc-media/plug/catalog.db',{timeout:100});
  lockDb.exec('BEGIN IMMEDIATE');
  try{
    const locked=await fetch(origin+'/library/manage',{method:'POST',headers:{...admin,
      Origin:'https://example.invalid','Content-Type':'application/json'},
      body:JSON.stringify({action:'exec',ids:[],csrf})});
    assert.equal(locked.status,403);
  }finally{lockDb.exec('ROLLBACK');lockDb.close();}
  const afterDb=new DatabaseSync('.tbc-media/plug/catalog.db',{readOnly:true});
  const after={revision:afterDb.prepare('SELECT revision FROM management_control').get().revision,
    states:afterDb.prepare('SELECT state,count(*) n FROM managed GROUP BY state ORDER BY state').all(),
    logs:afterDb.prepare('SELECT count(*) n FROM management_log').get().n};
  afterDb.close();
  assert.deepEqual(after,{...initial,logs:initial.logs+2});
  assert.equal((await fetch(origin+'/library',{headers:reader})).status,200);
  const browser=await launchBrowser();
  try{
    for(const device of ['Desktop Chrome','iPhone 13','iPhone 13 landscape']){
      const page=await browser.newPage({...devices[device],httpCredentials:{username:'operator',password:operator.password}});
      await page.goto(origin+'/library/manage');
      assert.equal(await page.locator('#grid > li').count(),25);
      const checks=page.locator('.pick');
      await checks.nth(0).check();
      assert.equal(await page.locator('#count').textContent(),'1');
      await checks.nth(1).check();
      assert.equal(await page.locator('#count').textContent(),'2');
      assert.match(await page.locator('#size').textContent(),/\d/);
      await page.locator('#state').selectOption('archived');
      assert.equal(await page.locator('#count').textContent(),'0');
      assert.equal(await page.locator('#empty').isVisible(),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.equal(await page.locator('#state').getAttribute('aria-label'),'Estado');
      assert.equal(await page.locator('#search').getAttribute('aria-label'),'Buscar por nombre o SHA-256');
      assert.equal(await page.locator('button[data-action="trash"]').isDisabled(),true);
      await page.close();
    }
  }finally{await browser.close();}
  console.log('OK · gestión HTTP: 25 registros, operator autenticado, tbc solo lectura, CSRF/origen y comandos rechazados; catálogo sin mutaciones.');
}finally{child.kill('SIGTERM');}
