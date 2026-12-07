let snapshot = { status: 'loading', update: false, online: typeof navigator === 'undefined' || navigator.onLine !== false, cached: null, total: null };
const listeners = new Set();
let registration, started = false, observing = false, requestId = 0;
const publish = change => { snapshot = { ...snapshot, ...change }; for (const fn of listeners) fn(snapshot); };
export const offlineSnapshot = () => snapshot;
export function onOfflineChange(fn) { listeners.add(fn); fn(snapshot); return () => listeners.delete(fn); }

function askWorker(worker, type) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const finish = () => { clearTimeout(timeout); channel.port1.close(); };
    const timeout = setTimeout(() => { finish(); reject(new Error('Offline check timed out')); }, 10000);
    channel.port1.onmessage = event => { finish(); resolve(event.data); };
    try { worker.postMessage({ type }, [channel.port2]); }
    catch (error) { finish(); reject(error); }
  });
}

async function check(repair = false) {
  if (!registration) return;
  publish({ update: !!registration.waiting && !!registration.active });
  if (!registration.active) return;
  const id = ++requestId;
  if (repair) publish({ status: 'loading' });
  try {
    const result = await askWorker(registration.active, repair ? 'REPAIR_OFFLINE' : 'OFFLINE_STATUS');
    if (id === requestId) publish({ status: result.ready ? 'ready' : 'error', cached: result.cached ?? null, total: result.total ?? null });
  } catch { if (id === requestId) publish({ status: 'error' }); }
}

export function activateUpdate() {
  if (!registration?.waiting) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
}

export async function retryOffline() {
  if (!registration || (!registration.active && !registration.installing && !registration.waiting)) {
    // Browsers may remove a registration whose very first install failed.
    registration = undefined; started = false;
    await registerOffline();
  }
  else {
    // A failed update must not prevent repairing the active release.
    try { await registration.update(); } catch { /* The active cache remains available. */ }
    await check(true);
  }
}

export async function registerOffline() {
  if (started) return;
  if (!('serviceWorker' in navigator) || !window.isSecureContext) { publish({ status: 'unsupported' }); return; }
  if (!observing) {
    observing = true;
    // Observe connectivity even if the first registration/download fails.
    window.addEventListener('online', () => { publish({ online: true }); retryOffline(); });
    window.addEventListener('offline', () => { publish({ online: false }); check(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    navigator.serviceWorker.addEventListener('controllerchange', () => check());
    navigator.serviceWorker.ready.then(() => check());
  }
  started = true;
  publish({ status: 'loading', online: navigator.onLine !== false });
  try {
    registration = await navigator.serviceWorker.register(new URL('./sw.js', document.baseURI), { scope: './', updateViaCache: 'none' });
    const watchInstalling = () => {
      const worker = registration.installing;
      if (!worker) return;
      const onState = () => {
        if (worker.state === 'activated' || worker.state === 'installed') check();
        if (worker.state === 'redundant' && !registration.active) publish({ status: 'error' });
      };
      worker.addEventListener('statechange', onState);
      onState();
    };
    registration.addEventListener('updatefound', watchInstalling);
    watchInstalling();
    check();
  } catch { started = false; publish({ status: 'error' }); }
}
