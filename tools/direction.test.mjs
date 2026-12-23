import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';

let server, url, browser;
before(async () => {
  server = spawn('python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1'], {
    cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'ignore']
  });
  const [line] = await once(server.stdout, 'data');
  url = `http://127.0.0.1:${/port (\d+)/.exec(line)[1]}/`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--enable-gpu', '--use-angle=gl', '--enable-unsafe-swiftshader'] });
});
after(async () => { server?.kill(); await browser?.close(); });

const built = page => page.waitForFunction(() => window.ride?.world?.built);
const road = page => page.evaluate(() => {
  const { P, N } = ride.dbg, laid = ride.world.kit.road.points, xyz = p => [p.x, p.y, p.z].map(Math.fround);
  return { n: N, start: xyz(P[0]), second: xyz(P[1]), last: xyz(P[N - 1]), laidStart: xyz(laid[0]), laidSecond: xyz(laid[1]), laidLast: xyz(laid[N - 1]) };
});
async function open(t, query = '') {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  t.after(() => page.close());
  await page.goto(url + query);
  return page;
}

test('the start screen asks, and Kårvåg first rides the same road backwards', async t => {
  const page = await open(t);
  await page.locator('#way').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => !!window.ride?.world), false, 'nothing is built before the answer');
  await page.click('[data-way="karvag"]');
  await built(page);
  const r = await road(page);
  assert.deepEqual(r.start, r.laidStart);
  assert.deepEqual(r.second, r.laidLast);
  assert.deepEqual(r.last, r.laidSecond);
  // Actually moving that way, and on the right-hand side of the road.
  await page.waitForFunction(() => ride.dist > 5);
  assert.ok(await page.evaluate(() => { const { P, N } = ride.dbg, i = Math.floor(ride.s / ride.len * N), p = P[i]; return Math.abs(ride.world.kit.road.near(p.x, p.z).s - (ride.len - ride.s)) < 5; }));

  // Losing the graphics reloads the page by itself: no question, same way.
  await page.evaluate(() => { window.old = true; document.querySelector('#c').dispatchEvent(new Event('webglcontextlost', { cancelable: true })); });
  await page.waitForFunction(() => !window.old && window.ride?.world?.built);
  assert.deepEqual((await road(page)).second, r.second);

  // An ordinary reload asks again, with the last answer ready under Enter.
  await page.reload();
  await page.locator('#way').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => document.activeElement.dataset.way), 'karvag');
});

test('Kvernes first is the road as surveyed', async t => {
  const page = await open(t);
  await page.click('[data-way="kvernes"]');
  await built(page);
  const r = await road(page);
  assert.deepEqual(r.second, r.laidSecond);
});

test('ghosts and best laps are kept apart', async t => {
  const page = await open(t, '?dir=karvag');
  await built(page);
  const best = () => page.evaluate(() => document.querySelector('#laptarget [data-l="best"]').hidden);
  await page.evaluate(() => { const n = Math.ceil(ride.len / 25); localStorage.setItem('golden-hour-ride-lap-averoya', JSON.stringify({ t: n, s: Array.from({ length: n + 1 }, (_, i) => i) })); });
  await page.reload(); await built(page);
  assert.equal(await best(), true, 'the other way round has no best lap yet');
  await page.goto(url + '?dir=kvernes'); await built(page);
  assert.equal(await best(), false);
});
