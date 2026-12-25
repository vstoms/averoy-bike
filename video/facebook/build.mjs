// Cuts the recordings in raw/ into the finished 45-second clip: averoya-facebook.mp4, 1080 × 1350 (4:5), 30 frames a second.
//   node video/facebook/record.mjs && node video/facebook/build.mjs        English
//   node video/facebook/build.mjs no                                       Norwegian: averoya-facebook-no.mp4
// The captions are yellow road signs like the ones in the game. Cuts fall on the beat of the game's own music, which has a new
// phrase every 7.39 s from 28.86 s into the track.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = p => fileURLToPath(new URL(p, import.meta.url)), RAW = here('raw/'), B = here('build/'), SOUND = here('../../assets/sound/');
mkdirSync(B, { recursive: true });
const FPS = 30, BEAT = 7.388 / 8, at = beats => Math.round(beats * BEAT * FPS), END = 45 * FPS;

// shot, first beat, seconds into the recording to start from
const CUT = [['hook', 0, 0], ['choose', 5, 0], ['reverse', 8, 0], ['church', 13, 0], ['hill', 16, 0], ['sheep', 21, 0], ['boat', 22, 0], ['cyclist', 23, 0], ['workout', 24, 0], ['pacer', 29, .6], ['coast', 32, 0]]
  .map(([name, b, from], i, all) => ({ name, from, start: at(b), end: all[i + 1] ? at(all[i + 1][1]) : END }));
const when = Object.fromEntries(CUT.map(c => [c.name, c]));

// The words. Each sign is two lines; the English start screen gets a sign only in Norwegian.
const LANG = process.argv[2] === 'no' ? 'no' : 'en';
const SAY = {
  en: { hook: ['Ride around Averøya', 'from your living room'], road: ['A real road,', 'recorded by GPS'], church: ['Kvernes stave church', 'after 9 kilometres'], hill: ['Your trainer', 'feels every hill'],
    workout: ['Workouts that', 'hold your watts'], pacer: ['Chase a pacer', 'or your best ride'], end: ['Averøya rundt', '49.6 km, free to ride'],
    small: 'For Bluetooth smart trainers, in Chrome or Edge.<br>Link in the post.', credit: 'Terrain © Kartverket. Map data © OpenStreetMap contributors.<br>Built on Golden Hour Ride by Jamie Marsland.' },
  no: { hook: ['Sykle Averøya rundt', 'hjemme i stua'], choose: ['Velg hvilken vei', 'du vil sykle'], road: ['Ekte vei,', 'målt med GPS'], church: ['Kvernes stavkirke', 'etter 9 kilometer'], hill: ['Kjenn bakken', 'før Leitet'],
    workout: ['Treningsøkter', 'med wattstyring'], pacer: ['Heng på en hare', 'eller slå deg selv'], end: ['Averøya rundt', '49,6 km, helt gratis'],
    small: 'For sykkelruller med Bluetooth, i Chrome eller Edge.<br>Lenke i innlegget.', credit: 'Terreng © Kartverket. Kartdata © OpenStreetMap-bidragsytere.<br>Bygger på Golden Hour Ride av Jamie Marsland.' },
}[LANG];

// lines: [text, number at the right]. x, y: middle of the sign. from, to: seconds into the clip. slow: the closing sign.
const sec = f => f / FPS, S = (shot, inn = .25, out = .2) => ({ from: sec(when[shot].start) + inn, to: sec(when[shot].end) - out });
const SIGNS = [
  { id: 'hook', lines: SAY.hook.map(t => [t]), size: 74, x: 540, y: 850, from: -1, to: S('hook').to },
  ...(SAY.choose ? [{ id: 'choose', lines: SAY.choose.map(t => [t]), size: 66, x: 540, y: 1070, ...S('choose', .15) }] : []),
  { id: 'road', lines: SAY.road.map(t => [t]), size: 50, x: 780, y: 900, arrow: false, ...S('reverse', .5) },
  { id: 'church', lines: SAY.church.map(t => [t]), size: 70, x: 540, y: 1130, ...S('church') },
  { id: 'hill', lines: SAY.hill.map(t => [t]), size: 54, x: 780, y: 900, arrow: false, ...S('hill') },
  { id: 'workout', lines: SAY.workout.map(t => [t]), size: 52, x: 780, y: 900, arrow: false, ...S('workout') },
  { id: 'pacer', lines: SAY.pacer.map(t => [t]), size: 74, x: 540, y: 930, ...S('pacer', .2) },
  { id: 'end', lines: SAY.end.map(t => [t]), size: 82, x: 540, y: 850, from: 5 * 7.388, to: 99, slow: true },
];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
const picture = async (name, html) => { await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{width:1080px;height:1350px;position:relative;font-family:'Liberation Sans',Arial,sans-serif;font-weight:700}</style>${html}`); await page.screenshot({ path: B + name + '.png', omitBackground: true }); };
for (const s of SIGNS) {
  const k = s.size, arrow = s.arrow === false ? '' : `<svg width="${k * .72}" height="${k * 1.75}" viewBox="0 0 34 70" style="flex:none"><path d="M17 0 34 23 22 18.5V70H12V18.5L0 23Z" fill="#171813"/></svg>`;
  await picture('sign-' + s.id, `<div style="position:absolute;left:${s.x}px;top:${s.y}px;transform:translate(-50%,-50%);filter:drop-shadow(0 10px 22px rgba(0,0,0,.45))"><div style="background:#ffca24;border-radius:${k * .26}px;padding:${k * .09}px"><div style="border:${Math.round(k * .07)}px solid #171813;border-radius:${k * .19}px;padding:${k * .3}px ${k * .42}px;display:flex;align-items:center;gap:${k * .42}px;color:#171813;font-size:${k}px;line-height:1.16;white-space:nowrap">${arrow}<div style="flex:1">${s.lines.map(([a, n = '']) => `<div style="display:flex;justify-content:space-between;gap:${k * .6}px"><span>${a}</span><span>${n}</span></div>`).join('')}</div></div></div></div>`);
}
await picture('small', `<div style="position:absolute;inset:0;color:#fff;text-align:center;text-shadow:0 2px 14px rgba(0,0,0,.75)"><p style="position:absolute;top:985px;width:100%;font-size:40px;line-height:1.35">${SAY.small}</p><p style="position:absolute;bottom:34px;width:100%;font-size:20px;line-height:1.45;font-weight:400;opacity:.92">${SAY.credit}</p></div>`);
await picture('tap', `<div style="position:absolute;left:${540 - 62}px;top:${769 - 62}px;width:124px;height:124px;border-radius:50%;border:6px solid #fff;background:rgba(255,255,255,.28)"></div>`);
await picture('shade', `<div style="position:absolute;inset:0;background:linear-gradient(rgba(10,12,16,0) 38%,rgba(10,12,16,.62) 78%)"></div>`);
await browser.close();

const inputs = [], input = (...a) => (inputs.push(...a), inputs.filter(x => x === '-i').length - 1), f = [];
const V = [];
for (const c of CUT) {
  const n = c.end - c.start;
  if (c.name === 'choose') {                                  // the first answer is lit, then the second, then it is tapped
    const a = input('-loop', '1', '-framerate', '30', '-i', RAW + 'choose-0.png'), b = input('-loop', '1', '-framerate', '30', '-i', RAW + 'choose-1.png'), n1 = at(6.5) - c.start;
    for (const [i, k, l] of [[a, n1, 'ca'], [b, n - n1, 'cb']]) f.push(`[${i}:v]trim=end_frame=${k},setpts=PTS-STARTPTS,crop=864:1080:108:230,scale=1080:1350:flags=lanczos,setsar=1,format=yuv420p[${l}]`);
    V.push('[ca]', '[cb]'); continue;
  }
  const i = input('-i', RAW + c.name + '.mp4');
  f.push(`[${i}:v]trim=start_frame=${Math.round(c.from * FPS)}:end_frame=${Math.round(c.from * FPS) + n},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[${c.name}]`); V.push(`[${c.name}]`);
}
f.push(`${V.join('')}concat=n=${V.length}:v=1:a=0,fps=30[v0]`);
let v = 0;
const lay = (file, from, to, { y = '0', fin = .16, fout = .14 } = {}) => {
  const i = input('-loop', '1', '-framerate', '30', '-t', '45', '-i', B + file + '.png');
  const fades = [from > 0 ? `fade=in:st=${from.toFixed(3)}:d=${fin}:alpha=1` : '', to < 45 ? `fade=out:st=${(to - fout).toFixed(3)}:d=${fout}:alpha=1` : ''].filter(Boolean).join(',');
  f.push(`[${i}:v]format=rgba${fades ? ',' + fades : ''}[o${v}]`, `[v${v}][o${v}]overlay=x=0:y='${y}':enable='between(t,${Math.max(0, from).toFixed(3)},${Math.min(45, to).toFixed(3)})'[v${v + 1}]`); v++;
};
const tap = sec(at(7.25));
lay('tap', tap, tap + .42, { fin: .05, fout: .3 });
const end = SIGNS.at(-1);
lay('shade', end.from, 99, { fin: .8 });
for (const s of SIGNS) lay('sign-' + s.id, s.from, s.to, s.from > 0 ? { y: `${s.slow ? 260 : 150}*exp(-${s.slow ? 6 : 11}*max(0,t-${s.from.toFixed(3)}))`, fin: s.slow ? .3 : .14 } : {});
lay('small', end.from + 1.1, 99, { fin: .6 });

// Sound: the game's music, with its own sea, birds and sheep where they belong, a breath of wind while riding, and one tap.
const T = n => [sec(when[n].start), sec(when[n].end)], A = [];
const bed = (args, vol, [from, to], extra = '', fade = .25) => { const i = input(...args); f.push(`[${i}:a]${extra}aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${(to - from).toFixed(3)},afade=in:d=${fade},afade=out:st=${(to - from - fade).toFixed(3)}:d=${fade},volume=${vol},adelay=${Math.round(from * 1000)}:all=1[a${A.length}]`); A.push(`[a${A.length}]`); };
bed(['-ss', '28.82', '-i', SOUND + 'music-golden.mp3'], 1, [0, 45], '', .02);
bed(['-stream_loop', '-1', '-i', SOUND + 'sea.mp3'], .5, T('hook')); bed(['-stream_loop', '-1', '-i', SOUND + 'sea.mp3'], .8, T('boat')); bed(['-stream_loop', '-1', '-i', SOUND + 'sea.mp3'], .7, T('coast'), '', 1.2);
bed(['-stream_loop', '-1', '-i', SOUND + 'birds.mp3'], .5, [T('reverse')[0], T('hill')[1]], '', .5);
bed(['-ss', '1', '-i', SOUND + 'sheep.mp3'], 1.6, T('sheep'), '', .06);
for (const n of ['hook', 'reverse', 'hill', 'cyclist', 'workout', 'pacer']) bed(['-f', 'lavfi', '-i', 'anoisesrc=c=pink:r=48000:a=0.5:seed=7'], n === 'hill' ? .035 : .07, T(n), 'lowpass=f=620,highpass=f=90,', .12);
bed(['-f', 'lavfi', '-i', "aevalsrc='0.6*sin(2*PI*620*t)*exp(-55*t)+0.35*sin(2*PI*1480*t)*exp(-95*t)':s=48000:d=0.3"], .5, [tap, tap + .3], '', .002);
f.push(`${A.join('')}amix=inputs=${A.length}:normalize=0,afade=out:st=42.4:d=2.6,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`);

const out = here(LANG === 'no' ? 'averoya-facebook-no.mp4' : 'averoya-facebook.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', f.join(';'), '-map', `[v${v}]`, '-map', '[a]', '-frames:v', String(END), '-t', '45', '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-maxrate', '20M', '-bufsize', '40M', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log(out);
