// Tras la compilación normal. El único servidor admitido es dist o la Preview indicada.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import '../scripts/compat/astro.mjs';
import { preview } from 'astro';
import { launchBrowser } from '../scripts/compat/browser.mjs';
import axe from 'axe-core';

const id = process.argv[2];
if (id && !/^(?:[0-9a-f]{8}|agentes-tbcweb)$/.test(id)) throw Error('Preview desconocida');
const site = id ? null : await preview({ server:{ host:'127.0.0.1', port:0 }, logLevel:'error' });
const baseURL = id ? 'https://' + id + '.tbcourcompany.pages.dev' : 'http://127.0.0.1:' + site.port;
const media = JSON.parse(readFileSync('dist/media/catalog.json','utf8'));
const expected = 41 + media.items.filter(item => !item.replaces).length;
const errors = [];
let browser;
try {
  browser = await launchBrowser();
  const page = await browser.newPage({ baseURL, reducedMotion:'reduce', viewport:{ width:390, height:844 } });
  page.on('pageerror', err => errors.push(err.name));
  page.on('response', res => { if (res.status() >= 400) errors.push(res.status()); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL && !url.pathname.endsWith('/catalog.json')) return route.continue();
    errors.push('Dependencia externa o catálogo en tiempo de ejecución');
    return route.abort();
  });
  const result = await page.request.get('/media/catalog.json',{ maxRedirects:0 });
  assert.equal(result.status(),200);
  assert.deepEqual(await result.json(),media);
  for (const path of ['/', '/proyectos/']) {
    const response = await page.goto(path);
    assert.equal(response.status(),200);
    if (id) {
      assert.match(response.headers()['x-robots-tag'],/noindex/i);
      assert.equal(response.headers()['x-content-type-options'],'nosniff');
    }
    await page.waitForTimeout(1000);
    const metrics = await page.evaluate(() => {
      const resources = performance.getEntriesByType('resource');
      return { KiB:Math.round(resources.reduce((n,r)=>n+r.transferSize,0)/1024),
        loadMs: Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd),
        videos:resources.filter(r=>r.initiatorType==='video').length };
    });
    console.log(baseURL, path, metrics);
    assert.equal(metrics.videos,0);
    assert.equal(await page.locator(path==='/' ? '.photo-slide, .video-card' : '[data-item]').count(), expected);
    await page.addScriptTag({ content:axe.source });
    assert.deepEqual(await page.evaluate(async ()=>(await axe.run(document)).violations.map(v=>v.id)),[]);
  }
  assert.equal(await page.locator('[data-group]').count(),4);
  for (const orientation of ['vertical','horizontal']) {
    for (const type of ['photo','video']) {
      const cards = page.locator('[data-item][data-type="'+type+'"][data-orientation="'+orientation+'"]');
      const sources = await cards.evaluateAll(nodes => nodes.map(n=>n.dataset.src));
      console.log(type,orientation,sources.length);
      const size = path => statSync('dist'+decodeURIComponent(path)).size;
      const src = sources.sort((a,b)=>size(a)-size(b))[0];
      const opener = cards.and(page.locator('[data-src="'+src+'"]')).locator('[data-open-item]');
      await opener.click();
      await page.waitForSelector('#viewer[open]');
      if (type==='photo') {
        await page.locator('#viewer-image').evaluate(img=>img.decode());
      } else {
        const video = page.locator('#viewer-video');
        await page.waitForFunction(()=>{
          const v=document.querySelector('#viewer-video');
          return v.seekable.length && v.seekable.end(0)>=v.duration/2;
        });
        await video.evaluate(v=>v.play());
        await page.waitForFunction(()=>document.querySelector('#viewer-video').currentTime>0);
        await video.evaluate(v=>{
          if (!(v instanceof HTMLVideoElement)) throw Error('Se esperaba el reproductor');
          v.pause();
          v.currentTime=v.duration/2;
        });
        await page.waitForFunction(()=>{
          const v=document.querySelector('#viewer-video');
          return v.paused && !v.seeking && Math.abs(v.currentTime-v.duration/2)<0.1;
        });
        await video.evaluate(v=>{v.currentTime=v.duration-0.3; return v.play();});
        await page.waitForFunction(()=>document.querySelector('#viewer-video').ended);
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector('#viewer',{state:'hidden'});
      assert.ok(await opener.evaluate(el=>el===document.activeElement));
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Cuatro galerías sin servidor de origen ni catálogo externo',expected);
} finally {
  await browser?.close();
  await site?.stop();
}
