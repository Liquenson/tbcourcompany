// Tras la compilación normal. El único servidor admitido es dist o la Preview indicada.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../scripts/compat/astro.mjs';
import { preview } from 'astro';
import { launchBrowser } from '../scripts/compat/browser.mjs';
import axe from 'axe-core';

const id = process.argv[2];
if (id && !/^(?:[0-9a-f]{8}|tbc-plug-and-publish)$/.test(id)) throw Error('Preview desconocida');
const site = id ? null : await preview({ server:{ host:'127.0.0.1', port:0 }, logLevel:'error' });
const baseURL = id ? 'https://' + id + '.tbcourcompany.pages.dev' : 'http://127.0.0.1:' + site.port;
const media = JSON.parse(readFileSync('dist/media/catalog.json','utf8'));
const expected = media.items.length;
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
    assert.ok(metrics.videos <= media.items.filter(item => item.type === 'video').length);
    assert.equal(await page.locator(path==='/' ? '.photo-slide, .video-card' : '[data-item]').count(), expected);
    assert.equal(await page.locator(path==='/' ? '.editorial-empty' : '#empty.is-visible').count(), expected===0 ? 1 : 0);
    await page.addScriptTag({ content:axe.source });
    assert.deepEqual(await page.evaluate(async ()=>(await axe.run(document)).violations.map(v=>v.id)),[]);
  }
  assert.equal(await page.locator('[data-group]').count(),5);
  assert.equal(await page.locator('[data-item]').count(),expected);
  assert.equal(await page.locator('#viewer[open]').count(),0);
  if (expected) {
    const detail = await page.goto('/proyectos/' + media.items[0].id + '/');
    assert.equal(detail.status(),200);
    const credit = page.locator('.media-credit a');
    assert.equal(await credit.innerText(),'© TBC Our Company · @cheosmoke');
    assert.equal(await credit.getAttribute('href'),'https://www.instagram.com/cheosmoke/');
  }
  assert.deepEqual(errors,[]);
  console.log('Cinco grupos de orientación, catálogo aprobado y sin medios fuera del catálogo',expected);
} finally {
  await browser?.close();
  await site?.stop();
}
