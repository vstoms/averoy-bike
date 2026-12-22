// Put together a plain static copy of the ride, to copy to your own web server. See SELF-HOSTING.md.
// Usage: node tools/build-site.mjs [output-dir]   (default: site)
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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

for (const f of ['index.html', 'kit-host.js', 'together.js', 'workouts.js', 'lakeside-world.js', 'alpine-world.js', 'alpine-village.js', 'LICENSE']) {
  cpSync(join(root, f), join(out, f));
}
cpSync(join(root, 'assets/leckhampton.js'), join(out, 'assets/leckhampton.js'));
cpSync(join(root, 'assets/leckhampton_osm.js'), join(out, 'assets/leckhampton_osm.js'));
cpSync(join(root, 'assets/alp.bin'), join(out, 'assets/alp.bin'));
for (const f of ['share.jpg', 'asphalt_02_diff_2k.jpg', 'asphalt_02_nor_gl_2k.jpg', 'bark_brown_02_diff_1k.jpg', 'bark_brown_02_nor_gl_1k.jpg', 'gravel_ground_01_diff_1k.jpg', 'leafy_grass_diff_2k.jpg', 'leafy_grass_nor_gl_1k.jpg', 'rock_face_03_diff_1k.jpg', 'rough_wood_diff_1k.jpg', 'rough_wood_nor_gl_1k.jpg']) {
  cpSync(join(root, 'assets', f), join(out, 'assets', f));
}
cpSync(join(root, 'assets/sound'), join(out, 'assets/sound'), { recursive: true });
cpSync(join(root, 'worlds/averoya'), join(out, 'worlds/averoya'), { recursive: true });

try { execFileSync('chmod', ['-R', 'a+rX', out]); } catch { /* not needed off-Unix */ }
try { console.log(execFileSync('du', ['-sh', out], { encoding: 'utf8' })); } catch { /* informational only */ }
