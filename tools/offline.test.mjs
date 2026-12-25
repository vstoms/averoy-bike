import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';

// The built site, on a server in a sub-folder that can be switched off, in a browser that can reach nothing else.
const TYPES = { html: 'text/html', js: 'text/javascript', jpg: 'image/jpeg', png: 'image/png', mp3: 'audio/mpeg' };
const work = mkdtempSync(join(tmpdir(), 'ride-offline-')), site = join(work, 'site');
const build = () => execFileSync('node', [fileURLToPath(new URL('build-site.mjs', import.meta.url)), site]);
let server, url, browser, context, up = true, asked = [];
before(async () => {
  build();
  server = createServer((q, r) => {
    if (!up) return q.socket.destroy();
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/ride\//, '') || 'index.html', file = join(site, path);
    if (!existsSync(file) || !statSync(file).isFile()) { r.writeHead(404); return r.end(); }
    const s = statSync(file), etag = `"${s.size}-${s.mtimeMs}"`;
    const same = q.headers['if-none-match'] === etag;
    asked.push([path, same ? 304 : 200]);
    r.writeHead(same ? 304 : 200, { etag, 'content-type': TYPES[path.split('.').pop()] || 'text/plain' });
    if (same) r.end(); else createReadStream(file).pipe(r);
  }).listen(0, '127.0.0.1');
  await new Promise(done => server.once('listening', done));
  url = `http://127.0.0.1:${server.address().port}/ride/`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--enable-gpu', '--use-angle=gl', '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  context = await browser.newContext({ viewport: { width: 960, height: 540 } });
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); rmSync(work, { recursive: true, force: true }); });

const riding = page => page.waitForFunction(() => window.ride?.world?.built && !document.getElementById('loading'), null, { timeout: 60000 });

test('one visit is enough to ride with no internet, and an update fetches only what changed', { timeout: 170000 }, async () => {
  let page = await context.newPage();
  await page.goto(url);
  await page.click('[data-way="karvag"]');
  assert.equal(await page.locator('#offline').isVisible(), false, 'nothing is saved yet');
  await riding(page);
  await page.waitForFunction(() => /without internet/.test(document.getElementById('toast').textContent), null, { timeout: 60000 });
  const small = ['sw.js', 'workouts.js', 'together.js'];      // the page asks for the last two with ?v=, which the browser counts as other files
  const twice = asked.filter(([p, code], i) => code === 200 && !small.includes(p) && asked.findIndex(a => a[0] === p && a[1] === 200) < i).map(a => a[0]);
  assert.deepEqual(twice, [], 'files the page already had are not sent again');
  await page.close();

  // The server goes away altogether.
  up = false; server.closeAllConnections();
  page = await context.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.locator('#offline').waitFor({ state: 'visible' });
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.click('[data-way="kvernes"]');
  await riding(page);
  await page.waitForFunction(() => ride.dist > 5);
  const sizes = await page.evaluate(() => Promise.all(['sea', 'music-golden'].map(n => fetch(`assets/sound/${n}.mp3`).then(r => r.arrayBuffer()).then(b => b.byteLength))));
  assert.deepEqual(sizes, ['sea', 'music-golden'].map(n => statSync(join(site, `assets/sound/${n}.mp3`)).size));
  assert.deepEqual(errors, []);

  // Back online with a new version: fetched during this ride, used from the next one.
  up = true; build();
  appendFileSync(join(site, 'workouts.js'), '\nexport const UPDATED = 1;\n');
  const { createHash } = await import('node:crypto'), { readFileSync, writeFileSync } = await import('node:fs');
  const sha = createHash('sha256').update(readFileSync(join(site, 'workouts.js'))).digest('hex').slice(0, 16), sw = join(site, 'sw.js');
  writeFileSync(sw, readFileSync(sw, 'utf8').replace(/("workouts\.js": ")\w+/, `$1${sha}`));
  asked = [];
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting, null, { timeout: 30000 });
  assert.deepEqual([...new Set(asked.map(a => a[0]))].sort(), ['sw.js', 'workouts.js']);
  assert.equal(await page.evaluate(async () => (await import('./workouts.js?check')).UPDATED), undefined, 'a ride under way keeps its version');
  await page.goto(url);
  await page.locator('#way').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(async () => (await import('./workouts.js?check')).UPDATED), 1);
});
