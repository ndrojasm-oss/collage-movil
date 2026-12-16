// Registro del service worker y aviso de version nueva. Las actualizaciones solo sustituyen el codigo en cache:
// los datos (IndexedDB) no se tocan.
export const UPDATE_MESSAGE = 'Hay una versión nueva. Toca para actualizar.';

// beforeReload (opcional): guarda el trabajo antes de recargar; si devuelve false o falla, no se recarga.
export async function setupPwa({ serviceWorker, showUpdate, reload, beforeReload }) {
  if (!serviceWorker) return;
  let asked = false;
  serviceWorker.addEventListener('controllerchange', () => {
    if (!asked) return; // primera instalacion (clients.claim): no recargar
    asked = false;
    Promise.resolve().then(() => (beforeReload ? beforeReload() : true)).then(
      (ok) => { if (ok !== false) reload(); },
      () => { /* no se pudo guardar: se sigue con la página abierta */ },
    );
  });
  const offer = (worker) => showUpdate(UPDATE_MESSAGE, () => { asked = true; worker.postMessage({ type: 'SKIP_WAITING' }); });
  try {
    const reg = await serviceWorker.register('./sw.js', { type: 'module' });
    if (reg.waiting && serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && serviceWorker.controller) offer(worker);
      });
    });
  } catch (e) {
    console.warn('Sin modo sin conexión:', e && e.message);
  }
}
