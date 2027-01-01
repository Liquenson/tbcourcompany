import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { configuration } from '../plug/library.mjs';
import { state } from '../media/files.mjs';

const port=14783,root=`http://127.0.0.1:${port}`;
const config=await configuration();
const operator=JSON.parse(await readFile(`${state}/agents/operator.json`,'utf8'));
const child=spawn(process.execPath,['scripts/social/control-center.mjs'],{
  env:{...process.env,TBC_PORT:String(port)},stdio:'ignore'
});
const auth=(user,password)=>'Basic '+Buffer.from(`${user}:${password}`).toString('base64');
const operatorHeaders={Authorization:auth('operator',operator.password)};
let browser;
try{
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('private test server timeout')),5000);
    const poll=async()=>{
      try{if((await fetch(root)).status===200){clearTimeout(timer);resolve();return;}}
      catch{}
      if(child.exitCode!==null){clearTimeout(timer);reject(Error('private test server exited'));return;}
      setTimeout(poll,100);
    };poll();
  });
  assert.equal((await fetch(`${root}/creative/media`)).status,401);
  const reader=await fetch(`${root}/creative/media`,{headers:{Authorization:auth('tbc',config.password)}});
  assert.equal(reader.status,200);
  const readHtml=await reader.text();
  assert.equal((readHtml.match(/data-card=/g)||[]).length,30);
  assert(!readHtml.includes('Aprobar editorialmente'));
  const admin=await fetch(`${root}/creative/media`,{headers:operatorHeaders});
  assert.equal(admin.status,200);
  const html=await admin.text();
  assert.equal((html.match(/data-card=/g)||[]).length,30);
  assert(html.includes('Aprobar editorialmente seleccionadas'));
  assert(html.includes('Seleccionar todas')&&html.includes('Limpiar selección'));
  assert.match(html,/Derechos [^·]+ · Editorial [^·]+ · privacidad (private|public)/);
  for(const look of ['ST · Standard','PT · Portrait','NT · Neutral','VV · Vivid','VV2 · Vivid 2',
    'FL · Film','IN · Instant','SH · Soft Highkey','BW · Black & White','SE · Sepia']) assert(html.includes(look));
  assert(html.includes('no perfil Sony oficial'));
  assert(!html.includes(config.source));
  const photoSignature=html.match(/<img[^>]+src="(\/creative\/media\/[a-f0-9]{64}\/signature)"/);
  assert(photoSignature,'photo signature preview missing');
  const photoResponse=await fetch(`${root}${photoSignature[1]}`,{headers:operatorHeaders});
  assert.equal(photoResponse.status,200);
  assert.match(photoResponse.headers.get('content-type'),/image\/webp/);
  const sonyPreview=html.match(/src="(\/creative\/media\/[a-f0-9]{64}\/sony-ST)"/);
  assert(sonyPreview,'Sony ST private preview missing');
  const sonyResponse=await fetch(`${root}${sonyPreview[1]}`,{headers:operatorHeaders});
  assert.equal(sonyResponse.status,200);
  assert.match(sonyResponse.headers.get('content-type'),/image\/webp/);
  const videoSignature=html.match(/<video[^>]+src="(\/creative\/media\/[a-f0-9]{64}\/signature)"/);
  assert(videoSignature,'video signature preview missing');
  const videoResponse=await fetch(`${root}${videoSignature[1]}`,{headers:{...operatorHeaders,Range:'bytes=0-63'}});
  assert.equal(videoResponse.status,206);
  assert.match(videoResponse.headers.get('content-type'),/video\/mp4/);
  const cine=html.match(/<video[^>]+src="(\/creative\/media\/[a-f0-9]{64}\/scinetone)"/);
  assert(cine,'private S-Cinetone candidate missing');
  const cineResponse=await fetch(`${root}${cine[1]}`,{headers:{...operatorHeaders,Range:'bytes=0-63'}});
  assert.equal(cineResponse.status,206);
  assert.match(cineResponse.headers.get('content-type'),/video\/mp4/);
  assert.equal((await fetch(`${root}${cine[1]}`)).status,401);
  const bad={...operatorHeaders,Origin:`https://${config.host}`,'Content-Type':'application/json'};
  for(const headers of [bad,{...operatorHeaders,Origin:'http://127.0.0.1:14783','Content-Type':'application/json'}]){
    const denied=await fetch(`${root}/creative/review`,{method:'POST',headers,
      body:JSON.stringify({csrf:'invalid',decision:'approved',items:[]})});
    assert.equal(denied.status,403);
  }
  browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
  const context=await browser.newContext({...devices['iPhone 13'],httpCredentials:{username:'operator',password:operator.password}});
  const page=await context.newPage();
  let submitted;
  await page.route('**/creative/review',async route=>{
    submitted=route.request().postDataJSON();
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,count:submitted.items.length})});
  });
  await page.goto(`${root}/creative/media`);
  await page.locator('[data-card]').first().waitFor();
  assert.equal(await page.locator('[data-card]').count(),30);
  assert((await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)));
  await page.locator('[data-selection="all"]').click();
  assert.equal(await page.locator('#count').innerText(),'30');
  await page.locator('[data-selection="clear"]').click();
  assert.equal(await page.locator('#count').innerText(),'0');
  const photoCards=page.locator('[data-card]').filter({has:page.locator('option[value="sony-ST"]')});
  assert.equal(await photoCards.count(),25);
  await photoCards.locator('.choose').nth(0).check();
  await photoCards.locator('.choose').nth(1).check();
  const firstVariant=photoCards.first().locator('.variant');
  await firstVariant.selectOption('sony-VV2');
  assert((await photoCards.first().locator('.sony-preview').getAttribute('src')).endsWith('/sony-VV2'));
  await firstVariant.selectOption('sony-ST');
  assert.equal(await page.locator('#count').innerText(),'2');
  assert(Number((await page.locator('#bytes').innerText()).replaceAll('.',''))>0);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('[data-batch="approved"]').click();
  await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Decisión registrada'));
  assert.equal(submitted.decision,'approved');
  assert.equal(submitted.items.length,2);
  assert(submitted.items.every(x=>/^[a-f0-9]{64}$/.test(x.sha)&&['sony-ST','natural','darktable','signature'].includes(x.variant)));
  const markedPhoto=html.match(/<img[^>]+src="(\/creative\/media\/[a-f0-9]{64}\/marked-natural)"/);
  const markedVideo=html.match(/<video[^>]+src="(\/creative\/media\/[a-f0-9]{64}\/marked-natural)"/);
  if(markedPhoto){const response=await fetch(`${root}${markedPhoto[1]}`,{headers:operatorHeaders});assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/image\/webp/)}
  if(markedVideo){const response=await fetch(`${root}${markedVideo[1]}`,{headers:{...operatorHeaders,Range:'bytes=0-63'}});assert.equal(response.status,206);assert.match(response.headers.get('content-type'),/video\/mp4/)}
  await context.close();
  console.log('OK · Creative Studio: 30 obras; tbc read-only; CSRF rechaza origen inválido; selección por lote y bytes en iPhone 13 emulado; POST real interceptado.');
}finally{
  if(browser)await browser.close();
  child.kill('SIGTERM');
}
