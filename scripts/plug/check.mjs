import assert from 'node:assert/strict';
import { get } from 'node:http';
import { spawn } from 'node:child_process';
import { configuration } from './library.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
const config=await configuration();
const port=14783;
const root='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['scripts/social/control-center.mjs'],{env:{...process.env,TBC_PORT:String(port)},stdio:'inherit'});
const headers={Authorization:'Basic '+Buffer.from('tbc:'+config.password).toString('base64')};
try {
  await sleep(600);
  assert.equal(child.exitCode,null);
  assert.equal((await fetch(root)).status,200);
  const status=(host,path)=>new Promise((resolve,reject)=>{
    get(root+path,{headers:{Host:host}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject);
  });
  assert.equal(await status('example.invalid','/'),403);
  assert.equal(await status(config.host,'/'),200);
  assert.equal(await status(config.host,'/library'),401);
  const url=root+'/library';
  assert.equal((await fetch(url)).status,401);
  assert.equal((await fetch(url,{headers:{Authorization:'Basic YTpi'}})).status,401);
  assert.equal((await fetch(url,{method:'POST',headers})).status,403);
  const page=await fetch(url,{headers});
  assert.equal(page.status,200);
  const html=await page.text();
  assert(!html.includes(config.source));
  const center=url+'/copyright';
  assert.equal((await fetch(center)).status,401);
  assert.equal((await fetch(center,{headers,method:'POST'})).status,403);
  const rights=await (await fetch(center,{headers})).text();
  assert( rights.includes('Sin verificar') && rights.includes('Sin autorización acreditada'));
  assert.equal((html.match(/<figure>/g)||[]).length,(html.match(/<figcaption>/g)||[]).length);
  const links=[...new Set(html.match(/\/library\/[a-f0-9]{64}\.(?:thumb\.webp|photo\.webp|720\.mp4|marked\.(?:mp4|webp))/g)||[])];
  assert(links.length);
  for(const path of links){
    assert.equal((await fetch(root+path)).status,401);
    const res=await fetch(root+path,{headers:{...headers,Range:'bytes=0-15'}});
    assert.equal(res.status,206);
    assert.equal((await res.arrayBuffer()).byteLength,16);
  }
  for(const suffix of ['/..%2fconfig.json','/'+'0'.repeat(64)+'.thumb.webp','/config.json'])
    assert.equal((await fetch(url+suffix,{headers})).status,404);
  assert.equal((await fetch(root+links[0],{headers:{...headers,Range:'bytes=10000000000-'}})).status,416);
  const filtered=await (await fetch(url+'?Tipo=video&q=%3Cscript%3E',{headers})).text();
  assert(filtered.includes('&lt;script&gt;')&&filtered.includes('Sin resultados'));
  console.log('OK HTTP',links.length);
} finally {child.kill();}
