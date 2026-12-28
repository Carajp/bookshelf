/* A tiny IndexedDB key/value store: the catalogue copy, the Drive index and the cover thumbnails. */
const Store = (() => {
  const open = new Promise((res, rej) => {
    const r = indexedDB.open('bookshelf', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('covers'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const run = async (name, mode, fn) => {
    const db = await open;
    return new Promise((res, rej) => {
      const t = db.transaction(name, mode), q = fn(t.objectStore(name));
      t.oncomplete = () => res(q.result); t.onerror = t.onabort = () => rej(t.error);
    });
  };
  return {
    get: (k, s = 'kv') => run(s, 'readonly', o => o.get(k)),
    set: (k, v, s = 'kv') => run(s, 'readwrite', o => o.put(v, k)),
    keys: s => run(s, 'readonly', o => o.getAllKeys()),
    clear: async () => { await run('kv', 'readwrite', o => o.clear()); await run('covers', 'readwrite', o => o.clear()); }
  };
})();
