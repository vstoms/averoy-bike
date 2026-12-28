import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { GEARS, NEUTRAL, gearRatio, trainerGrade } from '../gears.js';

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

test('24 road ratios preserve neutral, match crank torque and stay ordered even on descents', () => {
  assert.equal(GEARS, 24);
  assert.equal(gearRatio(1), 1);
  assert.equal(gearRatio(NEUTRAL), 2.5);
  assert.equal(gearRatio(GEARS), 50 / 11);
  for (const rpm of [0, 40, 85, 120, null]) for (const hill of [-18, -3, 0, 6, 12, 20]) {
    assert.equal(trainerGrade(hill, NEUTRAL, rpm, 80), hill);
    let last = -20;
    for (let g = 1; g <= GEARS; g++) {
      const load = trainerGrade(hill, g, rpm, 80);
      assert.ok(load >= last && load <= 20, `gear ${g}, ${rpm} rpm, ${hill}%`);
      last = load;
    }
  }
  assert.equal(trainerGrade(6, 9, null, 80), trainerGrade(6, 9, 80, 80));
  assert.ok(trainerGrade(12, 1, 85, 80) < 4);
  assert.ok(trainerGrade(-3, 24, 85, 80) > 0);
  // At 80 rpm on a 6% climb, the trainer and virtual wheel must demand the same power.
  const speed = ratio => ratio * 2.105 * 80 / 60;
  const watts = (v, grade) => v * (80 * 9.81 * (grade / 100 + .004) + .192 * v ** 2);
  for (let g = 1; g <= GEARS; g++) {
    const simulated = watts(speed(2.5), trainerGrade(6, g, 80, 80));
    assert.ok(Math.abs(simulated - watts(speed(gearRatio(g)), 6)) < .001);
  }
});

for (const kind of ['ftms&ftmsonly', 'fortius', 'fec&fecOnly', 'wahoo']) {
  test(`${kind}: virtual shifts use simulation mode, limit sudden resistance and respect workouts`, async t => {
    const page = await ridePage(t, `&trainer=pretend&hills=0&kind=${kind}`);
    assert.deepEqual(await page.evaluate(() => [ride.gear(), ride.auto.on, pretend.grade]), [15, false, 0]);
    await page.keyboard.press(',');
    await advance(page, 500);
    assert.equal(await page.evaluate(() => ride.gear()), 14);
    assert.ok(await page.evaluate(() => pretend.grade < 0));
    await page.evaluate(() => ride.say('gear twenty four'));
    await advance(page, 500);
    assert.equal(await page.evaluate(() => ride.gear()), 24);
    assert.ok(await page.evaluate(() => pretend.grade > 0 && pretend.grade <= 1.5));
    await advance(page, 500, 500, 500, 500, 500);
    assert.ok(await page.evaluate(() => pretend.grade > 4 && pretend.mode === 'sim' && !pretend.bad));
    await page.keyboard.press('.');
    assert.equal(await page.evaluate(() => ride.gear()), 24);
    assert.equal(await page.evaluate(() => ride.say('twenty-first gear')), 'Gear 21');
    await page.evaluate(() => ride.workStart(ride.WK.LIBRARY.find(w => w.id === 'tempo-45')));
    await page.keyboard.press('.');
    await advance(page, 500, 100, 500, 500);
    assert.deepEqual(await page.evaluate(() => [ride.gear(), ride.wo.bias, pretend.mode]), [21, 1.02, 'erg']);
  });
}

test('optional automatic shifting waits for sustained cadence and respects a manual shift', async t => {
  const page = await ridePage(t, '&trainer=pretend&ftmsonly&hills=0');
  const gear = () => page.evaluate(() => ride.gear());
  // The simulated rider settles at 89 rpm. Move the cadence band either side of it.
  const ticks = n => advance(page, ...Array(n).fill(500));
  await page.evaluate(() => ride.setAuto(true, 105, 120));
  await ticks(3);
  assert.equal(await gear(), 15);
  await ticks(6);
  assert.equal(await gear(), 14);
  await page.keyboard.press('.');
  await page.evaluate(() => ride.setAuto(true, 40, 55));
  await ticks(18);
  assert.equal(await gear(), 15, 'manual override lasts ten seconds');
  await ticks(5);
  assert.equal(await gear(), 16);
  await page.evaluate(() => { pretend.stop = true; });
  await ticks(14);
  assert.equal(await gear(), 16, 'no shifting when stopped');
});

test('slow frames advance the ride, energy, lap and workout together', async t => {
  const page = await ridePage(t, '');
  await page.evaluate(() => { ride.restart(); ride.workStart(ride.WK.LIBRARY[0]); });
  await advance(page, 100, 100, 100, 100, 100, 500, 500, 500, 500);
  const totals = await page.evaluate(() => [ride.time, ride.wo.t, ride.work, ride.dist, ride.track.length]);
  assert.ok(Math.abs(totals[0] - 2.5) < 0.02, totals);
  assert.ok(Math.abs(totals[1] - totals[0]) < 1e-6);
  assert.ok(Math.abs(totals[2] - totals[0] * 220) < 0.01);
  assert.ok(totals[3] > 12);
  assert.equal(totals[4], 3);
  await page.evaluate(() => { ride.s = ride.len - 10; });
  await advance(page, 100);
  await page.evaluate(() => { ride.s = 0; });
  await advance(page, 500);
  assert.deepEqual(await page.evaluate(() => ride.laps().done), [3]);
});

test('a demo segment disqualifies the ride even after pairing; a fresh trainer ride counts', async t => {
  const page = await ridePage(t, '');
  await advance(page, 500);
  await page.evaluate(async () => ride.useTrainer((await import('/tools/pretend-trainer.js')).pretend({ kind: 'power' }).trainer));
  const finish = async () => {
    // Jump forward to the final seconds of a five-minute effort.
    await page.evaluate(() => { ride.time = 300; ride.dist = 2500; ride.s = ride.len - 10; });
    await advance(page, 500);
    await page.evaluate(() => { ride.s = 0; });
    await advance(page, 500);
    return page.evaluate(() => [ride.laps().done.length, ride.laps().best, ride.keepGhost()]);
  };
  assert.deepEqual(await finish(), [1, 0, false]);
  await page.evaluate(() => ride.restart());
  const [laps, best, ghost] = await finish();
  assert.equal(laps, 1);
  assert.ok(best > 0 && ghost);
});

test('without a trainer the rider still controls power and the workout clock runs', async t => {
  const page = await ridePage(t, '');
  await page.evaluate(() => ride.workStart(ride.WK.LIBRARY[0]));
  const initial = await page.evaluate(() => ride.target);
  await page.keyboard.press('ArrowUp');
  await advance(page, 6000, 500);
  assert.equal(await page.evaluate(() => ride.target), initial + 10);
  assert.ok(await page.evaluate(() => ride.wo.t > 0 && ride.power > 0));
});
