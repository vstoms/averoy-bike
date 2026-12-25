// Opens the ride for filming: the page's clock is ours, so every frame is drawn at full quality however long it takes.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

export const W = 1080, H = 1350;
export async function studio() {
  const server = spawn('python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1'], { cwd: fileURLToPath(new URL('../../', import.meta.url)), stdio: ['ignore', 'pipe', 'ignore'] });
  const url = `http://127.0.0.1:${/port (\d+)/.exec((await once(server.stdout, 'data'))[0])[1]}/`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--enable-gpu', '--use-angle=gl', '--enable-unsafe-swiftshader'] });
  const open = async (query, { scale = 1 } = {}) => {
    const page = await browser.newPage({ viewport: { width: Math.round(W / scale), height: Math.round(H / scale) }, deviceScaleFactor: scale });
    page.on('pageerror', e => console.log('page error', e.message));
    await page.addInitScript(() => {
      const now = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window);
      let held = false, t = 0, queue = [];
      performance.now = () => held ? t : now();
      window.requestAnimationFrame = f => held ? queue.push(f) : raf(x => held ? queue.push(f) : f(x));
      window.hold = () => { t = now(); held = true; };
      window.step = ms => { t += ms; const q = queue; queue = []; for (const f of q) f(t); };
      try { localStorage.setItem('golden-hour-ride-welcomed', '1'); } catch {}
    });
    await page.goto(url + query);
    return page;
  };
  const ready = async page => {
    await page.waitForFunction(() => window.ride?.world?.built, null, { timeout: 90000 });
    await page.evaluate(() => { window.quoteUntil = 0; });
    await page.waitForFunction(() => !document.querySelector('#loading'), null, { timeout: 30000 });
  };
  return { open, ready, close: async () => { await browser.close(); server.kill(); } };
}
