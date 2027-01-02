// Antes de ejecutar, compilar con PUBLIC_MEDIA_CATALOG_URL=http://127.0.0.1:4891/catalog.json
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import '../scripts/compat/astro.mjs';
import { preview } from 'astro';
import axe from 'axe-core';
import { launchBrowser } from '../scripts/compat/browser.mjs';

const catalog = 'http://127.0.0.1:4891/catalog.json';
const compiled = JSON.parse(readFileSync('dist/media/catalog.json','utf8')).items;
const objects = new Map();
const items = [];
const fixtures = mkdtempSync(join(tmpdir(), 'tbc-browser-media-'));

// Los fixtures son sintéticos y privados; nunca se leen los medios heredados de dist.
for (const orientation of ['vertical', 'horizontal']) {
  const vertical = orientation === 'vertical';
  const width = vertical ? 180 : 320;
  const height = vertical ? 320 : 180;
  const photoPath = join(fixtures, orientation + '.webp');
  await sharp({ create: { width, height, channels: 3, background: vertical ? '#a7634b' : '#3f5367' } })
    .webp().toFile(photoPath);
  const photoId = String(items.length + 1).repeat(64);
  const photoSrc = 'objects/' + photoId + '.webp';
  objects.set(new URL(photoSrc, catalog).href, photoPath);
  items.push({ id: photoId, type: 'photo', orientation, title: 'Prueba photo ' + orientation + ' <b>texto</b>',
    src: photoSrc, thumb: photoSrc, width, height });

  const videoPath = join(fixtures, orientation + '.mp4');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=#26323b:s=${width}x${height}:r=24`,
    '-t', '2', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-y', videoPath]);
  const videoId = String(items.length + 1).repeat(64);
  const videoSrc = 'objects/' + videoId + '.mp4';
  objects.set(new URL(videoSrc, catalog).href, videoPath);
  items.push({ id: videoId, type: 'video', orientation, title: 'Prueba video ' + orientation + ' <b>texto</b>',
    src: videoSrc, thumb: photoSrc, width, height });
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

async function home(page, dynamic, verifyCoverAutoplay = false) {
  await page.click('.menu-toggle');
  assert.equal(await page.getAttribute('.menu-toggle', 'aria-expanded'), 'true');
  await page.keyboard.press('Tab');
  assert.ok(await page.locator('#main-nav a').first().evaluate(el => el === document.activeElement));
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('.menu-toggle', 'aria-expanded'), 'false');
  assert.ok(await page.locator('.menu-toggle').evaluate(el => el === document.activeElement));
  assert.ok(await page.locator('.contact-email[href^="mailto:"]').isVisible());
  const featured = compiled.filter(item => item.featured === true);
  assert.equal(await page.locator('[data-hero-cover]').count(), featured.length);
  if (featured.length > 1) {
    assert.ok(await page.locator('[data-hero-next]').isVisible());
    assert.equal(await page.locator('[data-hero-count]').textContent(), '01 / ' + String(featured.length).padStart(2, '0'));
    await page.click('[data-hero-next]');
    assert.equal(await page.locator('[data-hero-count]').textContent(), '02 / ' + String(featured.length).padStart(2, '0'));
    if (verifyCoverAutoplay) {
      await page.emulateMedia({ reducedMotion:'no-preference' });
      await page.waitForTimeout(3200);
      assert.equal(await page.locator('[data-hero-count]').textContent(), '03 / ' + String(featured.length).padStart(2, '0'));
      await page.click('[data-hero-toggle]');
    }
  }
  if (!dynamic) {
    if (!compiled.length) {
      assert.equal(await page.locator('.editorial-empty').count(), 1);
      assert.equal(await page.locator('.slide-next').count(), 0);
      assert.equal(await page.locator('.showreel-slide, .photo-slide, .video-card, [data-media-id]').count(), 0);
      assert.equal(await page.locator('.video-gallery').count(), 2);
    } else {
      assert.equal(await page.locator('.editorial-empty').count(), 0);
      assert.equal(await page.locator('.photo-slide').count(), compiled.filter(item => item.type === 'photo').length);
      assert.equal(await page.locator('.hero-cover-carousel').count(), featured.length ? 1 : 0);
    }
    return 0;
  }
  assert.ok(await page.locator('.video-gallery').first().evaluate(el =>
    el.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: 40, cancelable: true }))));
  assert.equal(await page.locator('[data-media-id]').count(),
    compiled.filter(item => item.type === 'photo' && !item.aboutOnly).length + items.length);
  assert.equal(await page.locator('.photo-slide').count(), compiled.filter(item => item.type === 'photo').length + 2);
  assert.equal(await page.locator('.video-card').count(), compiled.filter(item => item.type === 'video').length + 2);
  for (const photo of items.filter(item => item.type === 'photo')) {
    const image = page.locator('[data-media-id="' + photo.id + '"] img');
    assert.equal(await image.getAttribute('alt'), photo.title);
    await image.evaluate(img => { img.loading = 'eager'; });
    try {
      await waitForImage(page, '[data-media-id="' + photo.id + '"] img', new URL(photo.src, catalog).href);
    } catch (error) {
      console.error('Imagen sintética no cargada', await image.evaluate(img => ({ src: img.src, currentSrc: img.currentSrc, complete: img.complete, width: img.naturalWidth })));
      throw error;
    }
  }
  for (const video of items.filter(item => item.type === 'video')) {
    const player = page.locator('[data-media-id="' + video.id + '"] video');
    assert.equal(await player.getAttribute('src'), new URL(video.src, catalog).href);
    assert.equal(await player.getAttribute('poster'), new URL(video.thumb, catalog).href);
  }
  return page.locator('.photo-slide, .video-card').count();
}

async function archive(page, count, dynamic) {
  assert.equal(await page.locator('[data-group]').count(), 5);
  assert.equal(await page.locator('[data-item]').count(), count);
  assert.equal(Number(await page.textContent('.stat strong')), count);
  const visible = page.locator('[data-item]:not([hidden])');
  await page.fill('#search', 'sin resultados de prueba');
  assert.equal(await visible.count(), 0);
  assert.ok(await page.isVisible('#empty'));
  await page.fill('#search', dynamic ? 'prueba' : '');
  if (count === 0) {
    await page.click('button[data-type="photo"]');
    await page.click('button[data-orientation="vertical"]');
    assert.equal(await page.locator('[data-item]').count(), 0);
    assert.equal(await page.locator('[data-group]:visible').count(), 0);
    assert.ok(await page.isVisible('#empty'));
    return;
  }
  await page.click('button[data-type="photo"]');
  await page.click('button[data-orientation="vertical"]');
  assert.equal(await page.locator('[data-group]:visible').count(), 1);
  assert.equal(await visible.count(), dynamic ? 1 : compiled.filter(item => item.type === 'photo' && item.orientation === 'vertical').length);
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

async function checkWithoutScripts(browser, baseURL) {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  await page.route('**/*', route => route.request().url().startsWith(baseURL) ? route.continue() : route.abort());
  await page.goto('/');
  assert.ok(await page.locator('#main-nav a').first().isVisible());
  assert.equal(await page.locator('#inquiry-form').count(), 0);
  assert.ok(await page.locator('.contact-email[href^="mailto:"]').isVisible());
  await page.goto('/proyectos/');
  assert.ok(await page.locator('.toolbar').isHidden());
  assert.ok(await page.locator('.archive-note').isVisible());
  assert.equal(await page.locator('[data-item]').count(), compiled.length);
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
      const staticIds = path === '/'
        ? compiled.filter(item => item.type === 'photo' && !item.aboutOnly).length
        : compiled.filter(item => !item.aboutOnly).length;
      assert.equal(await page.locator('[data-media-id]').count(), staticIds + (dynamic ? items.length : 0));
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
      const expected = original + (dynamic ? items.length : 0);
      if (path === '/') {
        const count = await home(page, dynamic, mode === 'unavailable' && path === '/');
        if (mode === 'unavailable') original = compiled.length;
        else assert.equal(count, dynamic ? expected : 0);
      } else {
        if (mode === 'unavailable') await checkDetails(page, compiled.length);
        await archive(page, expected, dynamic);
      if (mode === 'invalid') {
        await page.click('button[data-type="all"]');
        await page.click('button[data-orientation="all"]');
        assert.equal(await page.locator('[data-item]').count(), compiled.length);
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
  rmSync(fixtures, { recursive: true, force: true });
}
