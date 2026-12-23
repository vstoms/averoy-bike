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
  url = `http://127.0.0.1:${/port (\d+)/.exec(line)[1]}/?ride`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--enable-gpu', '--use-angle=gl', '--enable-unsafe-swiftshader'] });
});
after(async () => { server?.kill(); await browser?.close(); });

async function ridePage(t, query) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  t.after(() => page.close());
  await page.clock.install();
  await page.goto(url + query);
  await page.waitForFunction(() => window.ride?.world?.built && (!location.search.includes('trainer=') || (ride.trainer && ride.hr())));
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  return page;
}

// Skip the wait, not the Bluetooth protocol. Each jump runs pending notifications,
// control writes and a frame; short steps let the quarter-second HUD catch up.
async function advance(page, ...steps) {
  for (const ms of steps) await page.clock.fastForward(ms);
}
const sample = page => page.evaluate(() => ({
  watts: ride.power, target: ride.target, work: ride.work, distance: ride.dist,
  connected: pretend.trainer.gatt.connected, elapsed: ride.wo.t, logged: ride.wo.log.length,
  status: document.querySelector('#devlabel').textContent, note: document.querySelector('#wo-line').textContent,
  alert: document.querySelector('#h-pwn').textContent, erg: pretend.mode === 'erg' && pretend.target
}));

for (const [name, kind] of [['FortiusANT', 'fortius'], ['Tacx FE-C', 'fec&fecOnly'], ['Tacx with Cycling Power', 'fec']]) {
  test(`${name}: missing watts, zero watts, disconnect and recovery`, async t => {
    const page = await ridePage(t, `&trainer=pretend&kind=${kind}`);
    await page.evaluate(() => ride.workStart(ride.WK.LIBRARY.find(w => w.id === 'tempo-45')));
    await advance(page, 500, 100, 500, 500);
    const running = await sample(page);
    assert.ok(running.watts > 0 && running.elapsed > 0 && running.erg > 80);

    await page.evaluate(() => { pretend.dropPower = true; });
    await advance(page, 3500);
    const brief = await sample(page);
    assert.ok(brief.elapsed > running.elapsed && brief.watts > 0, 'brief gaps are tolerated');
    await advance(page, 1600, 300, 100, 100, 100, 100, 100);
    const stale = await sample(page);
    assert.ok(stale.connected);
    assert.equal(stale.target, 0);
    assert.equal(stale.watts, 0);
    assert.match(stale.alert, /no power data/i);
    assert.match(stale.status, /no power data/i);
    assert.match(stale.note, /workout paused/i);
    assert.ok(stale.erg > 0 && stale.erg < running.erg, 'resistance eases');
    await page.keyboard.press('ArrowUp');
    await advance(page, 1500);
    const coast = await sample(page);
    assert.equal(coast.work, stale.work);
    assert.ok(coast.distance > stale.distance, 'the bike coasts rather than freezing');
    assert.equal(coast.elapsed, stale.elapsed);
    assert.equal(coast.logged, stale.logged);

    // Restore the stream while stationary: zero is live, but not pedalling.
    await page.evaluate(() => { pretend.stop = true; });
    await advance(page, 1500, 500);
    await page.evaluate(() => { pretend.dropPower = false; });
    await advance(page, 600, 600);
    const zero = await sample(page);
    assert.equal(zero.target, 0);
    assert.equal(zero.elapsed, stale.elapsed);
    assert.match(zero.status, /bike connected/i);
    await page.evaluate(() => { pretend.stop = false; });
    await advance(page, 600, 600);
    const recovered = await sample(page);
    assert.ok(recovered.elapsed > stale.elapsed && recovered.watts > 0);

    // A physical disconnect cuts power immediately. A GATT reconnect without
    // watts must not restart the clock, even with fresh cadence notifications.
    await page.evaluate(() => pretend.trainer.gatt.disconnect());
    const lost = await sample(page);
    assert.equal(lost.watts, 0);
    assert.equal(lost.target, 0);
    assert.match(lost.status, /disconnected/i);
    await advance(page, 1200);
    assert.equal((await sample(page)).elapsed, recovered.elapsed);
    await page.evaluate(() => { pretend.dropPower = true; });
    await advance(page, 1400, 100, 100, 600, 600);
    const rejoined = await sample(page);
    assert.ok(rejoined.connected);
    assert.equal(rejoined.elapsed, lost.elapsed);
    assert.equal(rejoined.watts, 0);
    await page.evaluate(() => { pretend.dropPower = false; });
    await advance(page, 600, 600);
    const resumed = await sample(page);
    assert.ok(resumed.elapsed > lost.elapsed && resumed.watts > 0);
    assert.match(resumed.status, /bike connected/i);

    await page.evaluate(() => { document.querySelector('#wo-pause').click(); pretend.trainer.gatt.disconnect(); });
    await advance(page, 2600, 100, 100, 600, 600);
    const paused = await sample(page);
    assert.ok(paused.connected && paused.watts > 0);
    assert.equal(paused.elapsed, resumed.elapsed, 'recovery respects a manual pause');
  });
}

test('without a trainer the rider still controls power and the workout clock runs', async t => {
  const page = await ridePage(t, '');
  await page.evaluate(() => ride.workStart(ride.WK.LIBRARY[0]));
  const initial = await page.evaluate(() => ride.target);
  await page.keyboard.press('ArrowUp');
  await advance(page, 6000, 500);
  assert.equal(await page.evaluate(() => ride.target), initial + 10);
  assert.ok(await page.evaluate(() => ride.wo.t > 0 && ride.power > 0));
});
