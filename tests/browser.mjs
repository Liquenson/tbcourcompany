// Antes de ejecutar, compilar con PUBLIC_MEDIA_CATALOG_URL=http://127.0.0.1:4891/catalog.json
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import '../scripts/compat/astro.mjs';
import { preview } from 'astro';
import axe from 'axe-core';
import { launchBrowser } from '../scripts/compat/browser.mjs';

const catalog = 'http://127.0.0.1:4891/catalog.json';
const objects = new Map();
const items = [];
const compiled = JSON.parse(readFileSync('dist/media/catalog.json', 'utf8')).items;

// Solo copias públicas. El navegador recibe los objetos sin abrir una conexión externa.
for (const orientation of ['vertical', 'horizontal']) {
  for (const type of ['photo', 'video']) {
    const photo = type === 'photo';
    const vertical = orientation === 'vertical';
    const dir = '/galeria/' + (photo ? 'fotografias' : 'videos') + '/' + orientation + '/';
    const extension = photo ? '.webp' : '.mp4';
    const size = name => statSync('dist' + dir + name).size;
    const files = readdirSync('dist' + dir).filter(name => name.endsWith(extension)).sort((a, b) => size(a) - size(b));
    const available = files.find(name => !compiled.some(item => item.replaces === dir + encodeURIComponent(name)));
    const file = available ?? files[0];
    const id = String(items.length + 1).repeat(64);
    const src = 'objects/' + id + extension;
    const thumb = photo ? src : items.at(-1).thumb;
    const title = 'Prueba ' + type + ' ' + orientation + ' <b>texto</b>';
    objects.set(new URL(src, catalog).href, 'dist' + dir + file);
    items.push({ id, type, orientation, title, src, thumb, width: vertical ? 360 : 640, height: vertical ? 640 : 360,
      ...(photo && vertical && available ? { replaces: dir + encodeURIComponent(file) } : {}) });
  }
}

async function audit(page) {
  await page.addScriptTag({ content: axe.source });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Desbordamiento a ' + width);
    if (width === 390 || width === 1440) {
      const issues = await page.evaluate(async () => (await axe.run(document)).violations.map(rule =>
        [rule.id, rule.impact, rule.nodes.map(node => node.target)]));
      assert.deepEqual(issues, [], 'axe a ' + width + ' px en ' + page.url() + ' ' + JSON.stringify(issues));
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

// Dimensions can be available while the browser is still loading a lazy image.
// Require a completed request and successful decode of the current selection.
async function waitForImage(page, selector, expected) {
  await page.waitForFunction(({ selector, expected }) => {
    const img = document.querySelector(selector);
    return img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0 &&
      !!img.currentSrc && img.currentSrc === (expected || img.src);
  }, { selector, expected }, { timeout: 15000 });
  await page.locator(selector).evaluate(img => img.decode());
}

async function home(page, dynamic) {
  await page.click('.menu-toggle');
  assert.equal(await page.getAttribute('.menu-toggle', 'aria-expanded'), 'true');
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('#main-nav a').first().evaluate(el => el === document.activeElement));
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('.menu-toggle', 'aria-expanded'), 'false');
  assert.ok(await page.locator('.menu-toggle').evaluate(el => el === document.activeElement));
  assert.ok(await page.locator('#inquiry-form').isVisible());
  assert.ok(await page.locator('.video-gallery').first().evaluate(el =>
    el.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: 40, cancelable: true }))));
  await page.click('.slide-next');
  assert.equal(await page.textContent('.current-slide'), '02');
  assert.equal(await page.locator('[data-slideshow]').count(), 2);
  assert.equal(await page.locator('.video-gallery').count(), 2);
  for (const track of await page.locator('[data-slideshow]').all()) {
    assert.equal(await track.locator('[data-toggle]').getAttribute('aria-pressed'), 'false');
    await track.locator('[data-next]').click();
    assert.match(await track.locator('[data-slide-count]').textContent(), /^02 /);
    await track.locator('[data-prev]').click();
    assert.match(await track.locator('[data-slide-count]').textContent(), /^01 /);
  }
  if (dynamic) {
    await page.click('.slideshow--horizontal [data-prev]');
    const last = page.locator('.slideshow--horizontal .is-active img');
    assert.equal(await last.getAttribute('alt'), items[2].title);
    await waitForImage(page, '.slideshow--horizontal .is-active img', new URL(items[2].src, catalog).href);
    for (const video of items.filter(item => item.type === 'video')) {
      const player = page.locator('[data-media-id="' + video.id + '"] video');
      assert.equal(await player.getAttribute('src'), new URL(video.src, catalog).href);
      assert.equal(await player.getAttribute('poster'), new URL(video.thumb, catalog).href);
    }
  }
  return page.locator('.photo-slide, .video-card').count();
}

async function archive(page, count, dynamic) {
  assert.equal(await page.locator('[data-group]').count(), 4);
  assert.equal(await page.locator('[data-item]').count(), count);
  assert.equal(Number(await page.textContent('.stat strong')), count);
  const visible = page.locator('[data-item]:not([hidden])');
  await page.fill('#search', 'sin resultados de prueba');
  assert.equal(await visible.count(), 0);
  assert.ok(await page.isVisible('#empty'));
  await page.fill('#search', dynamic ? 'prueba' : '');
  await page.click('button[data-type="photo"]');
  await page.click('button[data-orientation="vertical"]');
  assert.equal(await page.locator('[data-group]:visible').count(), 1);
  if (dynamic) assert.equal(await visible.count(), 1);
  await visible.first().locator('[data-open-item]').click();
  await page.waitForSelector('#viewer[open]');
  await waitForImage(page, '#viewer-image');
  if (dynamic) {
    assert.equal(await page.textContent('#viewer-title'), items[0].title);
    assert.equal(await page.locator('#viewer-title b').count(), 0);
  } else {
    const before = await page.textContent('#viewer-title');
    await page.keyboard.press('ArrowRight');
    assert.notEqual(await page.textContent('#viewer-title'), before);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.textContent('#viewer-title'), before);
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('#viewer', { state: 'hidden' });
  assert.ok(await visible.first().locator('[data-open-item]').evaluate(node => node === document.activeElement));
  if (dynamic) {
    await page.click('button[data-type="video"]');
    for (const item of items.filter(item => item.type === 'video')) {
      await page.click('button[data-orientation="' + item.orientation + '"]');
      assert.equal(await visible.count(), 1);
      await visible.locator('[data-open-item]').click();
      const player = page.locator('#viewer-video');
      await page.waitForFunction(() => document.querySelector('#viewer-video').videoWidth > 0);
      assert.equal(await page.textContent('#viewer-title'), item.title);
      await player.evaluate(video => video.play());
      await page.waitForFunction(() => document.querySelector('#viewer-video').currentTime > 0);
      await player.evaluate(video => { video.currentTime = video.duration / 2; });
      await page.waitForFunction(() => {
        const video = document.querySelector('#viewer-video');
        return !video.seeking && video.currentTime >= video.duration / 2;
      });
      await player.evaluate(video => { video.currentTime = Math.max(0, video.duration - 0.3); });
      await page.waitForFunction(() => document.querySelector('#viewer-video').ended);
      await page.click('#close');
      await page.waitForFunction(() => !document.querySelector('#viewer-video').hasAttribute('src'));
    }
  }
}

async function checkCarousel(page) {
  const control = page.locator('[data-pause]').first();
  await page.locator('.grid').first().scrollIntoViewIfNeeded();
  await page.mouse.move(1, 1);
  assert.match(await control.textContent(), /Reanudar/);
  await control.press('Space');
  await page.waitForFunction(() => document.querySelector('.grid').scrollLeft > 8);
  await control.press('Space');
  assert.match(await control.textContent(), /Reanudar/);
}

async function checkPauseAndFocus(page) {
  await page.setViewportSize({ width: 667, height: 320 });
  // Esperar al reajuste de la barra y el área de desplazamiento tras girar el dispositivo.
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) < innerHeight / 3);
  await page.locator('[data-pause]').first().focus();
  await page.keyboard.press('Tab');
  const first = page.locator('[data-open-item]').first();
  assert.ok(await first.evaluate(el => {
    const r = el.getBoundingClientRect();
    return el === document.activeElement && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el;
  }), 'Los filtros tapan la tarjeta enfocada en horizontal');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const group = page.locator('[data-group="video-vertical"]');
  await group.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.video-preview')).some(video => !video.paused));
  await group.locator('[data-pause]').click();
  assert.ok(await group.locator('video').evaluateAll(players => players.every(video => video.paused)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

async function checkWithoutScripts(browser, baseURL) {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  await page.route('**/*', route => route.request().url().startsWith(baseURL) ? route.continue() : route.abort());
  await page.goto('/');
  assert.ok(await page.locator('#main-nav a').first().isVisible());
  assert.ok(await page.locator('#inquiry-form').isHidden());
  assert.equal(await page.getAttribute('#inquiry-form', 'method'), 'dialog');
  assert.ok(await page.locator('.contact-email[href^="mailto:"]').isVisible());
  await page.goto('/proyectos/');
  assert.ok(await page.locator('.toolbar').isHidden());
  assert.ok(await page.locator('.detail-link').first().isVisible());
  await page.close();
}

async function checkDetails(page, count) {
  const thumbnails = page.locator('[data-item] .thumb > img');
  await thumbnails.evaluateAll(images => Promise.all(images.map(image => {
    image.loading = 'eager';
    return image.decode();
  })));
  const links = await page.locator('.detail-link').evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
  assert.equal(new Set(links).size, count);
  const sitemap = await page.request.get('/proyectos.xml');
  assert.equal(sitemap.status(), 200);
  const listed = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(listed.sort(), links.map(link => 'https://tbcourcompany.com' + link).sort());
  for (const link of links) {
    assert.match(link, /^\/proyectos\/[a-z0-9-]+\/$/);
    const response = await page.request.get(link, { maxRedirects: 0 });
    assert.equal(response.status(), 200);
    assert.ok((await response.text()).includes('https://tbcourcompany.com' + link));
  }
  console.log(links.length, 'fichas locales con sitemap y URL canónica y', await thumbnails.count(), 'miniaturas decodificadas');
}

// Pages sirve también las solicitudes Range con HTTP 200. Exigir un salto
// efectivo en pausa evita confundir la reproducción natural con una búsqueda.
async function staticSeeking(page, baseURL) {
  for (const orientation of ['vertical', 'horizontal']) {
    const paths = await page.locator('[data-item][data-type="video"][data-orientation="' + orientation + '"]')
      .evaluateAll(cards => cards.map(card => card.dataset.src));
    const size = path => statSync('dist' + decodeURIComponent(path)).size;
    const path = paths.filter(path => path.endsWith('.mp4')).sort((a, b) => size(a) - size(b))[0];
    const url = new URL(path, baseURL).href;
    await page.route(url, route => route.fulfill({
      status: 200, path: 'dist' + decodeURIComponent(path), contentType: 'video/mp4',
      headers: { 'Content-Length': String(size(path)) },
    }));
    const card = page.locator('[data-item][data-src="' + path + '"]');
    await card.locator('[data-open-item]').click();
    const video = page.locator('#viewer-video');
    await page.waitForFunction(() => {
      const v = document.querySelector('#viewer-video');
      return v.currentSrc.startsWith('blob:') && v.seekable.length && v.seekable.end(0) >= v.duration / 2;
    });
    await video.evaluate(v => { v.pause(); v.currentTime = v.duration / 2; });
    await page.waitForFunction(() => {
      const v = document.querySelector('#viewer-video');
      return v.paused && !v.seeking && Math.abs(v.currentTime - v.duration / 2) < 0.1;
    });
    assert.equal(await page.locator('#download').getAttribute('href'), path);
    await video.evaluate(v => { v.currentTime = v.duration - 0.3; return v.play(); });
    await page.waitForFunction(() => document.querySelector('#viewer-video').ended);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#viewer-video').hasAttribute('src'));
  }
  console.log('Búsqueda en pausa y final en ambos vídeos estáticos con respuesta 200');
}

async function run(browser, baseURL) {
  const errors = [];
  await checkWithoutScripts(browser, baseURL);
  let original = 0;
  for (const mode of ['unavailable', 'dynamic', 'invalid']) {
    const dynamic = mode === 'dynamic';
    for (const path of ['/', '/proyectos/']) {
      const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      page.setDefaultTimeout(7500);
      const videos = new Set();
      const headers = { 'Access-Control-Allow-Origin': '*' };
      let requests = 0;
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', req => { if (req.resourceType() === 'media') videos.add(req.url()); });
      page.on('response', res => {
        if (res.status() >= 400 && res.url() !== catalog) errors.push('HTTP ' + res.status() + ' en ' + res.request().resourceType());
      });
      await page.route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith(baseURL)) return route.continue();
        if (url === catalog) {
          requests++;
          if (mode === 'unavailable') return route.fulfill({ status: 503, headers });
          const entries = dynamic ? items : [items[0], { ...items[1], src: 'https://invalid.example/x.mp4' }];
          return route.fulfill({ headers, json: { version: 1, items: entries } });
        }
        if (objects.has(url)) {
          // La búsqueda del reproductor necesita respuestas parciales como las de R2.
          const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
          if (!range) return route.fulfill({ headers, path: objects.get(url) });
          const bytes = readFileSync(objects.get(url));
          const start = Number(range[1]);
          const end = Math.min(Number(range[2] || bytes.length - 1), bytes.length - 1);
          if (start > end) return route.fulfill({ status: 416, headers });
          return route.fulfill({
            status: 206, body: bytes.subarray(start, end + 1), contentType: 'video/mp4',
            headers: { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${bytes.length}` },
          });
        }
        errors.push('Solicitud inesperada a ' + new URL(url).origin);
        return route.abort();
      });
      assert.equal((await page.goto(path)).status(), 200);
      if (dynamic) await page.waitForSelector('[data-media-id]', { state: 'attached' });
      // Mismo intervalo de medición que en la auditoría inicial.
      await page.waitForTimeout(1000);
      assert.equal(requests, 1, 'Verifica PUBLIC_MEDIA_CATALOG_URL en la compilación');
      assert.equal(await page.locator('[data-media-id]').count(), dynamic ? items.length : 0);
      const metrics = await page.evaluate(() => {
        const resources = performance.getEntriesByType('resource');
        return {
          KiB: Math.round(resources.reduce((n, r) => n + r.transferSize, 0) / 1024),
          images: resources.filter(r => r.initiatorType === 'img').length,
          loadMs: Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd),
        };
      });
      console.log(path, mode, { ...metrics, videos: videos.size });
      assert.equal(videos.size, 0, 'Descarga de vídeo sin interacción y con movimiento reducido');
      if (mode !== 'invalid') await audit(page);
      const expected = original + (dynamic ? items.filter(item => !item.replaces).length : 0);
      if (path === '/') {
        const count = await home(page, dynamic);
        if (mode === 'unavailable') original = count;
        else assert.equal(count, expected);
      } else {
        if (mode === 'dynamic') await checkCarousel(page);
        if (mode === 'unavailable') {
          await checkDetails(page, expected);
          await staticSeeking(page, baseURL);
        }
        await archive(page, expected, dynamic);
        if (mode === 'invalid') {
          await page.click('button[data-type="all"]');
          await page.click('button[data-orientation="all"]');
          await checkPauseAndFocus(page);
        }
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
}

const server = await preview({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
try {
  const browser = await launchBrowser();
  try {
    await run(browser, 'http://127.0.0.1:' + server.port + '/');
    console.log('Pruebas de navegador superadas en Chromium', browser.version());
  } finally {
    await browser.close();
  }
} finally {
  await server.stop();
}
