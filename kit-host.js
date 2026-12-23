// Runs a world-kit (version 1) world that is hosted with the ride, such as worlds/averoya/.
//
// These worlds are our own files on our own server, so they run in the page itself, without a sandbox. Do not point this at
// a world from someone you do not trust. The world draws on its own canvas underneath the ride's transparent one, which
// adds the handlebars, the numbers and any other riders on top.
//
// open() loads the world and its route. build() is called once the ride has made its road; step() and render() run each frame.
import * as THREE from 'three';
import { fjordLife } from './fjord-life.js';

const SOUNDS = { birds: ['birds', 0.5], pines: ['pines', 0.35], sea: ['sea', 1], winter: ['season-winter', 0.3], none: null };

// Repeatable random numbers (mulberry32). Worlds depend on this exact sequence for where everything stands.
const random = seed => {
  let a = (seed >>> 0) || 1;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
};

function makeRoad(P, length, lane) {
  const n = P.length, CELL = 64, wrap = i => (i % n + n) % n;
  const points = P.map(p => new THREE.Vector3(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z)));
  const along = points.map((_, i) => new THREE.Vector3().subVectors(points[wrap(i + 1)], points[wrap(i - 1)]).normalize());
  const at = (s, out = { p: new THREE.Vector3(), t: new THREE.Vector3(), r: new THREE.Vector3() }) => {
    const f = ((s % length) + length) % length / length * n, i = Math.floor(f) % n, j = (i + 1) % n, k = f - Math.floor(f);
    out.p.lerpVectors(points[i], points[j], k);
    out.t.lerpVectors(along[i], along[j], k).normalize();
    out.r.set(-out.t.z, 0, out.t.x).normalize();
    return out;
  };
  const cells = new Map(), key = (cx, cz) => cx * 65536 + cz;
  points.forEach((p, i) => {
    const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
  });
  const near = (x, z) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = Infinity, bi = 0;
    const look = i => { const d = (points[i].x - x) ** 2 + (points[i].z - z) ** 2; if (d < best) { best = d; bi = i; } };
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const i of cells.get(key(cx + dx, cz + dz)) || []) look(i);
    if (best === Infinity) for (let i = 0; i < n; i += 4) look(i);      // far from the road: every 6 m is close enough
    const p = points[bi], t = along[bi];
    return { d: Math.sqrt(best), s: bi / n * length, y: p.y, side: Math.sign((x - p.x) * -t.z + (z - p.z) * t.x) || 1 };
  };
  return { points, length, at, near, lane, width: 7 };
}

export async function open(folder, { scene: rideScene, camera: rideCamera, renderer: rideRenderer, onLook, onError }) {
  const base = new URL(folder.replace(/\/?$/, '/'), import.meta.url);
  const world = await import(new URL('world.js', base));
  if (typeof world.default !== 'function') throw new Error(folder + '/world.js has no default export to build the world');

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:-1;pointer-events:none';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  document.documentElement.style.background = '#000';
  document.body.style.background = 'transparent';
  document.body.prepend(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 1500); });

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(rideCamera.fov, innerWidth / innerHeight, 0.1, 20000);
  const state = { s: 0, lap: 0, speed: 0, time: 0, dt: 0, gradient: 0 }, each = [];
  let draw = null;
  const me = { name: world.name, road: world.route || null, look: world.look || {}, busy: true, view: NaN, looked: false, kit: null };
  me.bed = SOUNDS[me.look.sounds || 'birds'] ?? null;

  me.resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  };
  me.resize();

  me.build = async (P, length, lane) => {
    const file = name => new URL(String(name).replace(/^\.?\//, ''), base).href;
    me.kit = {
      THREE, scene, camera, renderer, state, version: 1, road: makeRoad(P, length, lane), file, random,
      texture: (name, { srgb = true, repeat } = {}) => {
        const t = new THREE.TextureLoader().load(file(name));
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
        if (repeat) t.repeat.set(...(Array.isArray(repeat) ? repeat : [repeat, repeat]));
        return t;
      },
      onFrame: fn => { each.push(fn); }, setRender: fn => { draw = fn; },
      light: look => { me.look = look; onLook(look); }
    };
    try { await world.default(me.kit); fjordLife(me.kit); me.built = true; } catch (e) { onError(e); }
    me.busy = false;
  };

  me.step = (dt, lap, speed, s, time, gradient) => {
    if (!me.built) return;
    rideCamera.updateMatrixWorld();
    rideCamera.getWorldPosition(camera.position); rideCamera.getWorldQuaternion(camera.quaternion);
    if (camera.fov !== rideCamera.fov) { camera.fov = rideCamera.fov; camera.updateProjectionMatrix(); }
    Object.assign(state, { s, lap, speed, time, gradient, dt: Math.min(dt, 0.1) });
    for (const fn of [...each]) try { fn(state, state.dt); } catch (e) { each.splice(each.indexOf(fn), 1); onError(e); }      // a broken effect stops; the ride does not
  };
  me.render = () => {
    if (me.built) try { draw ? draw(state.dt) : renderer.render(scene, camera); } catch (e) { if (!draw) throw e; draw = null; onError(e); }
    rideRenderer.setClearColor(0x000000, 0); rideRenderer.clear(); rideRenderer.render(rideScene, rideCamera);
  };
  return me;
}
