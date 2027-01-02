// Ejecutar contra la compilación local de pruebas preparada por browser-check.mjs.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readdir, readFile, rename, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../scripts/compat/astro.mjs';
import { preview } from 'astro';
import { launchBrowser } from '../scripts/compat/browser.mjs';
import sharp from 'sharp';
import { hash, init, json } from '../scripts/media/files.mjs';
import { groups, scan } from '../scripts/media/scan.mjs';
import { sync } from '../scripts/media/derive.mjs';
import { approved } from '../scripts/media/approval.mjs';

const origin = 'http://127.0.0.1:4891';
const compiled = JSON.parse(await readFile('dist/media/catalog.json','utf8')).items;
const compiledPublic = compiled.filter(item => !item.aboutOnly);
const compiledHomePhotos = compiledPublic.filter(item => item.type === 'photo');
const scratch = await mkdtemp(join(tmpdir(), 'tbc-live-'));
const watchdog = setTimeout(() => {
  console.error('Timeout de integración: live-catalog superó 120 segundos.');
  process.exit(1);
}, 120_000);
const source = join(scratch, 'source');
const gallery = join(scratch, 'legacy');
const state = join(scratch, 'state');
await init(state);
for (const [input, output] of groups) {
  await mkdir(join(source, input), { recursive: true });
  await mkdir(join(gallery, output), { recursive: true });
}

async function snapshot() {
  const files = [];
  for (const dir of ['src', 'dist']) {
    for (const name of (await readdir(dir, { recursive: true })).sort()) {
      const file = join(dir, name);
      const info = await stat(file);
      if (info.isFile()) files.push([file, info.mtimeMs, await hash(file)]);
    }
  }
  return files;
}

// El almacén conserva en memoria únicamente los bytes de las piezas aprobadas.
async function project(prepared, decisions, report) {
  const catalog = approved(prepared, decisions, report);
  const bytes = new Map([['/catalog.json', JSON.stringify(catalog)]]);
  for (const { src, thumb } of catalog.items) {
    for (const key of [src, thumb]) bytes.set('/' + key, await readFile(join(state, key)));
  }
  return { bytes, items: catalog.items };
}

async function fixture(group, width, height, background) {
  await sharp({ create: { width, height, channels: 3, background } })
    .png().toFile(join(source, groups[group][0], 'synthetic.png'));
}

const before = await snapshot();
await fixture(0, 480, 960, '#397455');
const first = await scan(source, gallery);
assert.deepEqual(await sync(source, state, first), { prepared: 1, reused: 0 });
console.log('Fixture inicial sincronizado.');
const prepared = () => json(join(state, 'prepared.json'));
const decision = ({id,src,thumb}, title) => ({id,src,thumb,title});
const decisions = [decision((await prepared()).items[0], 'Prueba inicial')];
let store = await project(await prepared(), decisions, first);
const site = await preview({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const baseURL = 'http://127.0.0.1:' + site.port;
const bucket = createServer((req, res) => {
  const body = store.bytes.get(req.url);
  if (!body || req.method !== 'GET') return res.writeHead(404).end();
  res.writeHead(200, {
    'Access-Control-Allow-Origin': baseURL,
    'Content-Type': req.url === '/catalog.json' ? 'application/json' : 'image/webp',
    'Cache-Control': 'no-store',
  }).end(body);
});

let browser;
try {
  bucket.listen(4891, '127.0.0.1');
  await once(bucket, 'listening');
  browser = await launchBrowser();
  const context = await browser.newContext({ reducedMotion: 'reduce', baseURL });
  const errors = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL || url.origin === origin) return route.continue();
    errors.push('Origen inesperado ' + url.origin);
    return route.abort();
  });

  const pages = new Map();
  for (const path of ['/', '/proyectos/']) {
    const page = await context.newPage();
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(10000);
    pages.set(path, page);
    await page.goto(path);
    await page.waitForSelector('[data-media-id]', { state: 'attached' });
    assert.equal(await page.locator('[data-media-id]').count(),
      (path === '/' ? compiledHomePhotos.length : compiledPublic.length) + 1);
  }
  console.log('Portada y archivo con primera pieza listos.');

  await fixture(1, 960, 480, '#29709d');
  const second = await scan(source, gallery, first);
  assert.deepEqual(await sync(source, state, second), { prepared: 2, reused: 1 });
  const next = await prepared();
  const added = next.items.find(item => item.id !== decisions[0].id);
  const pending = await project(next, decisions, second);
  assert.deepEqual(pending, store);
  const fetchOptions = { signal: AbortSignal.timeout(10_000) };
  assert.equal((await fetch(origin + '/' + added.src, fetchOptions)).status, 404);
  assert.equal((await fetch(origin + '/prepared.json', fetchOptions)).status, 404);
  decisions.push(decision(added, 'Alta incremental'));
  store = await project(next, decisions, second);
  const newItem = store.items[1];
  console.log('Alta incremental lista; comprobando navegadores abiertos.');

  // Simular el apagado del equipo de ingesta retirando las rutas temporales.
  await rename(scratch, scratch + '-disconnected');
  for (const [path, page] of pages) {
    console.log('Verificando recarga con fuente desconectada:', path);
    assert.equal((await page.reload()).status(), 200);
    const card = page.locator('[data-media-id="' + newItem.id + '"]');
    await card.waitFor({ state: 'attached' });
    assert.equal(await page.locator('[data-media-id]').count(),
      (path === '/' ? compiledHomePhotos.length : compiledPublic.length) + 2);
    if (path === '/') {
      assert.equal(await card.locator('img').getAttribute('alt'), newItem.title);
    } else {
      await page.fill('#search', newItem.title);
      await card.locator('[data-open-item]').click();
      assert.equal(await page.textContent('#viewer-title'), newItem.title);
    }
    const image = path === '/' ? card.locator('img') : page.locator('#viewer-image');
    assert.equal(await image.getAttribute('src'), origin + '/' + newItem.src);
    await image.evaluate(async img => {
      img.loading = 'eager';
      await img.decode();
      if (img.naturalWidth !== 960 || img.naturalHeight !== 480) throw Error('Dimensiones inesperadas');
    });
    console.log('Recarga y derivado verificados:', path);
  }

  // Si el propio almacén está caído, las dos páginas deben seguir siendo navegables.
  console.log('Cerrando conexiones del almacén de prueba.');
  bucket.closeAllConnections();
  await new Promise(resolve => bucket.close(resolve));
  console.log('Almacén de prueba cerrado.');
  for (const [path, page] of pages) {
    console.log('Verificando degradación sin almacén:', path);
    const failed = page.waitForEvent('requestfailed', req => req.url() === origin + '/catalog.json');
    assert.equal((await page.reload()).status(), 200);
    await failed;
    assert.equal(await page.locator('[data-media-id]').count(),
      path === '/' ? compiledHomePhotos.length : compiledPublic.length);
    if (path === '/') {
      assert.equal(await page.locator('.editorial-empty').count(), compiledHomePhotos.length ? 0 : 1);
      assert.equal(await page.locator('.photo-slide, .video-card').count(), compiledPublic.length);
      assert.equal(await page.locator('.slideshow--vertical [data-next]').count(), compiledHomePhotos.length ? 1 : 0);
    } else {
      assert.equal(await page.locator('[data-item]').count(), compiledPublic.length);
      assert.equal(await page.locator('#empty.is-visible').count(), compiledPublic.length ? 0 : 1);
    }
    console.log('Degradación verificada:', path);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(await snapshot(), before);
  console.log('Alta aprobada en portada y archivo, 1 derivado reutilizado, fuente desconectada, caída del almacén y src/dist intactos.');
} finally {
  await browser?.close();
  if (bucket.listening) await new Promise(resolve => bucket.close(resolve));
  await site.stop();
  clearTimeout(watchdog);
}
