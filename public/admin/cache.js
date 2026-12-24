// ═══════════════════════════════════════════════════════════════════
//  LOCAL CACHE  (admin)
//  Keeps the last loaded catalog and sales summary in this browser
//  (IndexedDB), so opening the panel does not re-read everything from
//  Firestore. One record per key, overwritten each time: it never piles up.
//  A failure here is never fatal: the panel just loads from the server.
// ═══════════════════════════════════════════════════════════════════

const STORE = 'kv';

function withStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('ofg-admin', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      try {
        const tx  = database.transaction(STORE, mode);
        const req = run(tx.objectStore(STORE));
        tx.oncomplete = () => { database.close(); resolve(req.result); };
        tx.onabort = tx.onerror = () => { database.close(); reject(tx.error); };
      } catch (err) { database.close(); reject(err); }
    };
  });
}

const read  = key => withStore('readonly', s => s.get(key)).catch(() => null);
const write = (key, data) => withStore('readwrite', s => s.put(data, key))
  .catch(err => console.warn('Local cache not saved:', err?.message));

export const readCatalog  = () => read('catalog');
export const writeCatalog = data => write('catalog', data);
export const readOrders   = () => read('orders');
export const writeOrders  = data => write('orders', data);
