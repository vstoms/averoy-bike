// Films the shots for the Facebook clip, frame by frame, in the real game. Writes raw/<shot>.mp4.
//   node video/facebook/record.mjs              every shot
//   node video/facebook/record.mjs hill sheep   just those
//   node video/facebook/record.mjs --stills     three pictures of each instead (raw/<shot>-0.jpg …)
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { studio } from './studio.mjs';

const OUT = fileURLToPath(new URL('./raw/', import.meta.url)), FPS = 30;
mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2), stills = args.includes('--stills'), only = args.filter(a => !a.startsWith('--'));

// s: metres round the lap. v: speed in m/s. hud: the ride's own numbers on show, with a simulated trainer.
// cam: a free camera, as (t, road) => ({ p: position, l: what it looks at, f: field of view }); without one, the rider's own eyes.
const SHOTS = {
  hook:    { secs: 5.2, s: 8885, v: 11.5 },
  reverse: { secs: 5.2, s: 231, v: 9.5, dir: 'karvag', hud: true },
  church:  { secs: 4.4, s: 8740, cam: t => ({ p: [8710 - t * 2.6, 52 + t * .5, -676 + t * 1.4], l: [8684, 41.5, -598], f: 47 }) },
  hill:    { secs: 5.4, s: 3222, v: 4.6, hud: true },
  sheep:   { secs: 2, s: 10332, cam: (t, road) => { const p = road.at(10332).p, d = Math.hypot(p.x - 7988, p.z - 703), k = (11 - t * .8) / d; return { p: [7988 + (p.x - 7988) * k, 4.9, 703 + (p.z - 703) * k], l: [7988, 3.8, 703], f: 42 }; } },
  boat:    { secs: 2, s: 7098, cam: (t, road, boat) => ({ p: [boat[0] + 24.3 - t, 4.6, boat[2] - 23], l: [boat[0], 4.8, boat[2]], f: 44 }) },
  cyclist: { secs: 2, s: 6816, v: 10 },
  workout: { secs: 5, s: 14690, v: 9.5, hud: true, workout: 'over-unders' },
  pacer:   { secs: 4.6, s: 16960, v: 10, pacer: true },
  coast:   { secs: 15.8, s: 10150, cam: (t, road) => { const u = Math.min(1, t / 15.8), e = u * u * (3 - 2 * u), s = 10150 + 11 * t, q = road.at(s), px = q.p.x, py = q.p.y, pz = q.p.z, rx = q.r.x, rz = q.r.z;
             const g = road.at(s + 70), up = 2.2 + 13 * e, side = 1.2 - 5 * e, look = 2 - 26 * e; return { p: [px + rx * side, py + up, pz + rz * side], l: [g.p.x + g.r.x * look, g.p.y + 2 + 3 * e, g.p.z + g.r.z * look], f: 56 }; } },
};

const st = await studio();
async function film(name) {
  const o = SHOTS[name], hud = !!o.hud;
  const page = await st.open(`?ride&dir=${o.dir || 'kvernes'}${hud ? '&trainer=pretend' : ''}`, { scale: hud ? 2 : 1 });
  await st.ready(page);
  if (hud) await page.waitForFunction(() => ride.trainer && ride.hr());
  await page.addStyleTag({ content: '#credit, #toast, #lapsay { display: none !important } * { cursor: none !important }' });
  await page.evaluate(({ o, cam }) => {
    if (!o.hud) document.body.classList.add('clean');
    ride.setDevices(false);
    const W = 215; ride.target = ride.power = W; ride.v = o.v || 8; ride.s = o.s;
    if (o.hud) { ride.dist = o.s; ride.time = o.s / 8.6; ride.work = ride.time * 204; pretend.bpm = 141; pretend.watts = pretend.natural = W; }
    if (o.workout) { ride.setFTP(230); ride.workStart(ride.WK.LIBRARY.find(w => w.id === o.workout)); ride.wo.t = 700; }
    if (o.pacer) { ride.pacer.set = true; ride.pacer.watts = 215; ride.setPacer(true); ride.pacer.gap = 7.5; ride.pacer.v = ride.v; }
    if (cam) {
      const { camera, onFrame, road, scene } = ride.world.kit, f = (0, eval)('(' + cam + ')');
      document.querySelector('#c').style.opacity = 0;
      const lane = { at: s => { const q = road.at(s); return { p: q.p.clone(), t: q.t.clone(), r: q.r.clone() }; } };
      let boat; scene.traverse(x => { if (x.isGroup && Math.abs(x.position.x - 7728) < 1 && Math.abs(x.position.z + 1936) < 1) boat = x; });
      window.shotT = 0; let b0;
      onFrame(() => { b0 ||= boat.position.clone().add(boat.children[0].position).toArray(); const c = f(window.shotT, lane, b0); camera.position.set(...c.p); camera.lookAt(...c.l); camera.fov = c.f; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); });
    }
  }, { o: { ...o, cam: null }, cam: o.cam && o.cam.toString() });
  await page.waitForTimeout(o.hud ? 2500 : 600);              // textures, and the trainer's first readings
  await page.evaluate(o => { hold(); window.shotT = 0; ride.s = o.s; ride.v = o.v || 8; if (o.pacer) { ride.pacer.gap = 7.5; ride.pacer.v = ride.v; } if (o.name === 'cyclist') ride.time = 0; if (o.workout) ride.wo.t = 717.5; for (let i = 0; i < 3; i++) step(1000 / 60); }, { ...o, cam: null, name });
  const frames = Math.round(o.secs * FPS), marks = [0, Math.floor(frames / 2), frames - 1];
  const enc = stills ? null : spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'fast', '-crf', '12', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', OUT + name + '.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let i = 0; i < frames; i++) {
    // two steps a frame: the game lowers its picture quality if it thinks it is running below 30 frames a second
    await page.evaluate(t => { for (let k = 0; k < 2; k++) { window.shotT = t + k / 60; step(1000 / 60); } }, i / FPS);
    if (stills) { if (marks.includes(i)) await page.screenshot({ path: `${OUT}${name}-${marks.indexOf(i)}.jpg`, type: 'jpeg', quality: 88 }); continue; }
    if (!enc.stdin.write(await page.screenshot({ type: 'jpeg', quality: 97 }))) await once(enc.stdin, 'drain');
  }
  if (enc) { enc.stdin.end(); await once(enc, 'close'); }
  console.log(name, frames, 'frames', ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  await page.close();
}
// The start screen, as pictures: each answer lit in turn.
async function choose() {
  const page = await st.open('', { scale: 2.5 });
  await page.locator('#way').waitFor({ state: 'visible' });
  await page.addStyleTag({ content: '#loading :is(q, cite) { display: none !important }' });
  await page.waitForTimeout(400); await page.screenshot({ path: OUT + 'choose-0.png' });
  await page.focus('[data-way="karvag"]'); await page.waitForTimeout(300); await page.screenshot({ path: OUT + 'choose-1.png' });
  const b = await page.locator('[data-way="karvag"]').boundingBox(); console.log('button', JSON.stringify(b));
  await page.close();
}
try {
  const jobs = [...Object.keys(SHOTS), 'choose'].filter(n => !only.length || only.includes(n)).sort((a, b) => (SHOTS[b]?.secs || 0) - (SHOTS[a]?.secs || 0));
  await Promise.all(Array.from({ length: 3 }, async () => { for (let n; (n = jobs.shift());) n === 'choose' ? await choose() : await film(n); }));
} finally { await st.close(); }
