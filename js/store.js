// One small key-value table in IndexedDB. If the browser refuses it, the app still runs from memory.
// Swapping this file is all a native wrapper, or a linked Obsidian folder, would need.
const mem = new Map();
const open = new Promise(done => {
  try {
    const q = indexedDB.open('bench', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => done(q.result);
    q.onerror = q.onblocked = () => done(null);
  } catch { done(null); }
});
async function run(mode, fn) {
  const db = await open; if (!db) return null;
  return new Promise((ok, no) => { const t = db.transaction('kv', mode), out = fn(t.objectStore('kv')); t.oncomplete = () => ok(out?.result); t.onerror = t.onabort = () => no(t.error); });
}
export const persistent = open.then(db => !!db);
export async function loadAll() {
  try {
    const db = await open; if (!db) return new Map(mem);
    return await new Promise((ok, no) => { const out = new Map(), c = db.transaction('kv').objectStore('kv').openCursor(); c.onsuccess = () => { const r = c.result; if (!r) return ok(out); out.set(r.key, r.value); r.continue(); }; c.onerror = () => no(c.error); });
  } catch { return new Map(mem); }
}
export const put = (k, v) => { mem.set(k, v); return run('readwrite', s => s.put(v, k)); };
export const del = k => { mem.delete(k); return run('readwrite', s => s.delete(k)); };
