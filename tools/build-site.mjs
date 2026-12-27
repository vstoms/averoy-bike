// Put together a plain static copy of the ride, to copy to your own web server. See SELF-HOSTING.md.
// Usage: node tools/build-site.mjs [output-dir]   (default: site)
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || 'site');

// The world is edited in ../aaveroya-ride/Averoya. Where that folder exists, bring the copy here up to date first.
const world = resolve(root, '../aaveroya-ride/Averoya');
if (existsSync(join(world, 'world.js'))) {
  rmSync(join(root, 'worlds/averoya'), { recursive: true, force: true });
  cpSync(world, join(root, 'worlds/averoya'), { recursive: true });
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'assets/sound'), { recursive: true });
mkdirSync(join(out, 'worlds'), { recursive: true });

for (const f of ['index.html', 'kit-host.js', 'fjord-life.js', 'together.js', 'workouts.js', 'ride-fit.js', 'gears.js', 'offline.js', 'LICENSE']) {
  cpSync(join(root, f), join(out, f));
}
for (const f of ['share.jpg', 'asphalt_02_diff_2k.jpg', 'asphalt_02_nor_gl_2k.jpg', 'bark_brown_02_diff_1k.jpg', 'bark_brown_02_nor_gl_1k.jpg', 'gravel_ground_01_diff_1k.jpg', 'leafy_grass_diff_2k.jpg', 'leafy_grass_nor_gl_1k.jpg', 'rock_face_03_diff_1k.jpg', 'rough_wood_diff_1k.jpg', 'rough_wood_nor_gl_1k.jpg']) {
  cpSync(join(root, 'assets', f), join(out, 'assets', f));
}
cpSync(join(root, 'assets/sound'), join(out, 'assets/sound'), { recursive: true });
cpSync(join(root, 'worlds/averoya'), join(out, 'worlds/averoya'), { recursive: true });
cpSync(join(root, 'vendor'), join(out, 'vendor'), { recursive: true });

// The worker that keeps the ride for use without internet, with every file the Averøya ride can ask for.
const unused = /(^|\/)LICENSE$|\.md$|^assets\/share\.jpg$|^assets\/sound\/(music-christmas|season-)/;
const files = {};
for (const e of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  const full = join(e.parentPath, e.name), path = relative(out, full).split(sep).join('/');
  if (!unused.test(path)) files[path] = createHash('sha256').update(readFileSync(full)).digest('hex').slice(0, 16);
}
const worker = readFileSync(join(root, 'tools/offline-worker.js'), 'utf8'), slot = '{/* path: hash */}';
if (!worker.includes(slot)) throw new Error('tools/offline-worker.js has no place for the file list');
// Identify the running build, not the latest deployment. Include the worker and all
// offline assets, then hash the stamped page for the worker's integrity check.
const manifest = () => JSON.stringify(files, Object.keys(files).sort(), 1);
const version = createHash('sha256').update(worker).update(manifest()).digest('hex').slice(0, 10);
const page = join(out, 'index.html');
const html = readFileSync(page, 'utf8').replace('id="app-version">Development', `id="app-version">${version}`);
writeFileSync(page, html);
files['index.html'] = createHash('sha256').update(html).digest('hex').slice(0, 16);
writeFileSync(join(out, 'sw.js'), worker.replace(slot, manifest));

try { execFileSync('chmod', ['-R', 'a+rX', out]); } catch { /* not needed off-Unix */ }
try { console.log(execFileSync('du', ['-sh', out], { encoding: 'utf8' })); } catch { /* informational only */ }
