// ============================================================
// 送信待ちの箱（電波が弱い場所でも撮った分を失わない）
//   撮った写真・位置・時刻をまず IndexedDB に入れ、送れたら消す。
//   IndexedDB が使えない環境では、このタブの中のメモリだけに入れる（閉じると消える）。
// ============================================================
window.Queue = (function () {
  let db = null, mem = [], ready = null;

  function open() {
    if (ready) return ready;
    ready = new Promise((res) => {
      if (!window.indexedDB) { res(null); return; }
      let req;
      try { req = indexedDB.open('plant-map', 1); } catch (e) { res(null); return; }
      req.onupgradeneeded = () => req.result.createObjectStore('pending', { keyPath: 'cid' });
      req.onsuccess = () => { db = req.result; res(db); };
      req.onerror = () => res(null);
    });
    return ready;
  }
  function tx(mode, fn) {
    return open().then((d) => new Promise((res) => {
      if (!d) { res(fn(null)); return; }
      const t = d.transaction('pending', mode), st = t.objectStore('pending');
      let out;
      const r = fn(st);
      if (r && r.onsuccess === null) { r.onsuccess = () => { out = r.result; }; }
      t.oncomplete = () => res(out);
      t.onerror = () => res(undefined);
    }));
  }

  async function put(item) {
    const d = await open();
    if (!d) { mem = mem.filter((x) => x.cid !== item.cid).concat([item]); return true; }
    await tx('readwrite', (st) => st.put(item));
    return true;
  }
  async function remove(cid) {
    const d = await open();
    if (!d) { mem = mem.filter((x) => x.cid !== cid); return; }
    await tx('readwrite', (st) => st.delete(cid));
  }
  async function all() {
    const d = await open();
    if (!d) return mem.slice();
    const r = await tx('readonly', (st) => st.getAll());
    return (r || []).sort((a, b) => a.at - b.at);
  }
  return { put, remove, all };
})();
