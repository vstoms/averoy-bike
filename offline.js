// The source folder has no worker. A static build stamps its content version into About.
const $ = id => document.getElementById(id);
const scope = new URL('./', location.href).href;
const script = new URL('sw.js', scope).href;
const lastKey = `averoya-last-check:${scope}`;

function waitFor(worker, states) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(false), 120000);
    function finish(ok) {
      clearTimeout(timeout);
      worker.removeEventListener('statechange', changed);
      if (ok) resolve(); else reject(new Error('The offline installation did not complete.'));
    }
    function changed() {
      if (states.includes(worker.state)) finish(true);
      else if (worker.state === 'redundant') finish(false);
    }
    worker.addEventListener('statechange', changed);
    changed();
  });
}

// Ask the active worker which entries belong to its build. A registration alone
// doesn't mean that the browser still has all the files.
async function saved(worker, restore = false) {
  if (!worker) return false;
  const channel = new MessageChannel();
  try {
    return await new Promise(resolve => {
      const timer = setTimeout(() => resolve(false), restore ? 120000 : 4000);
      channel.port1.onmessage = e => { clearTimeout(timer); resolve(e.data === true); };
      worker.postMessage(restore ? 'restore' : 'offline-status', [channel.port2]);
    });
  } finally { channel.port1.close(); }
}

export function offlineSettings({ notify, beforeReload }) {
  const sw = navigator.serviceWorker;
  const built = $('app-version').textContent !== 'Development';
  const supported = built && sw && window.caches;
  const check = $('check-updates'), clear = $('clear-offline');
  let reg, busy = false, available = false, checked = 0, status = '', deferred = false;
  const now = document.querySelectorAll('[data-update-now]'), later = document.querySelectorAll('[data-update-later]');
  try { checked = Number(localStorage.getItem(lastKey)); } catch {}

  function render() {
    const label = available ? 'Available offline' : 'Not saved offline';
    $('cache-status').textContent = label;
    $('cache-status').classList.toggle('saved', available);
    const ready = !!reg?.waiting;
    $('about-summary').textContent = ready ? 'Update ready' : label;
    $('update-status').textContent = ready && !busy ? (deferred ? 'Ready when you stop or next open the ride.' : 'A new version is available.') : status;
    $('update-notice').hidden = !ready || deferred || busy;
    $('d-update').hidden = !ready || busy;
    for (const button of now) button.hidden = !ready || busy;
    for (const button of later) button.hidden = !ready || deferred || busy;
    check.hidden = ready;
    $('last-checked').textContent = 'Last checked: ' + (checked ? new Date(checked).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
    check.disabled = !supported || busy;
    clear.disabled = !reg || busy || !!reg.installing;
  }

  async function registration() {
    const found = await sw.getRegistration(scope);
    if (!found || found.scope !== scope) return null;
    const worker = found.active || found.waiting || found.installing;
    if (worker && worker.scriptURL !== script) throw new Error('Another app controls this address.');
    return found;
  }

  // A browser can discover an update independently of the manual check.
  function watch(registration) {
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (reg !== registration || busy) return;
        if (worker.state === 'installed') deferred = false;
        render();
      });
    });
  }

  async function newestVersion() {
    if (!supported) {
      status = built ? 'Offline saving requires a supported browser and HTTPS or localhost.' : 'Offline updates are available in the built site.';
      render(); return;
    }
    try {
      reg = await registration();
      if (reg?.waiting) await activate();
      if (reg) watch(reg);
      available = await saved(reg?.active);
      $('offline').hidden = !available;
    } catch { status = 'Could not read offline storage.'; }
    render();
  }

  async function checkVersion() {
    if (!supported || busy) return;
    busy = true;
    status = 'Checking for updates…'; render();
    try {
      reg = await registration();
      const first = !reg?.active;
      if (!reg) {
        reg = await sw.register(script, { updateViaCache: 'none' });
        watch(reg);
        if ('bluetooth' in navigator) navigator.storage?.persist?.().catch(() => {});
      } else if (!reg.installing) await reg.update();
      const worker = reg.installing || reg.waiting || reg.active;
      if (first || reg.installing) {
        status = first ? 'Saving for offline use…' : 'Downloading update…'; render();
        await waitFor(worker, first ? ['activated'] : ['installed', 'activated']);
      }
      available = await saved(reg.active);
      // Re-registering in the same tab can reuse the old worker without an install event.
      if (!available && !reg.waiting) {
        status = 'Saving for offline use…'; render();
        available = await saved(reg.active, true);
        if (!available) throw new Error('Incomplete offline copy');
      }
      checked = Date.now();
      try { localStorage.setItem(lastKey, checked); } catch {}
      status = reg.waiting ? 'A new version is available.' : 'You are up to date.';
      if (first && available) notify('Saved. You can now ride without internet', 5000);
    } catch {
      status = navigator.onLine ? 'Could not check or save the update. Try again later.' : 'Offline. Reconnect to check for updates.';
    } finally { busy = false; render(); }
  }

  async function clearCache() {
    if (!reg || busy || !confirm('Clear the offline copy of Averøya rundt? You will need internet next time you open it. Your settings, ride history and records will stay on this device.')) return;
    busy = true; status = 'Clearing offline cache…'; render();
    try {
      await reg.unregister();
      reg = null; available = false; deferred = false;
      // Other apps and ride folders on this origin must keep their own caches.
      const cache = await caches.open('averoya-offline');
      const entries = (await cache.keys()).filter(r => r.url.startsWith(scope) && new URL(r.url).searchParams.has('sha'));
      await Promise.all(entries.map(r => cache.delete(r)));
      status = 'Offline copy cleared. Check for updates to save it again.';
    } catch { status = 'Could not clear the offline copy.'; }
    finally { busy = false; render(); }
  }

  async function activate() {
    const worker = reg.waiting;
    worker.postMessage('activate');
    await waitFor(worker, ['activated']);
    location.reload();
    await new Promise(() => {}); // Do not start the old build while navigating.
  }

  for (const button of later) button.addEventListener('click', () => {
    deferred = true; render();
    notify('Update ready when you stop or next open the ride', 4000);
  });
  for (const button of now) button.addEventListener('click', async () => {
    if (busy || !reg?.waiting || !beforeReload()) return;
    busy = true; status = 'Applying update…'; render();
    try { await activate(); }
    catch {
      busy = false; status = 'Update failed. Reopen the ride to try again.';
      notify(status, 5000); render();
    }
  });
  check.addEventListener('click', checkVersion);
  clear.addEventListener('click', clearCache);
  function saveOffline() {
    if (!navigator.connection?.saveData) return checkVersion();
    status = 'Automatic checks paused by Data Saver.'; render();
  }
  return { newestVersion, saveOffline };
}
