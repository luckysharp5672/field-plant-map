// ============================================================
// 記録のまとめ（field-log の model.js を写して、観察・確定の行に合わせた）
//   サーバーから行（[時刻, pid, 名前, 種類, キー, JSON]）を差分で受け取り、ここで観察の一覧にまとめる。
// ============================================================
window.Model = (function () {
  const C = window.CONTENT;
  let rows = [], epoch = 0, total = 0, gen = 0;
  let status = {}, species = {}, chars = {};
  let syncing = false;
  const listeners = [];
  const photos = {}, photoWait = {};
  let plants = [], plantById = {}, zones = [];

  async function loadData() {
    const [p, z] = await Promise.all([fetch('data/plants.json').then((r) => r.json()), fetch('data/zones.json').then((r) => r.json())]);
    plants = p.plants; zones = z.zones;
    plantById = {}; plants.forEach((x) => { plantById[x.id] = x; });
  }
  // 図鑑にない植物は、キャラと一緒に作った説明か、判定が返した名前を使う
  const plant = (id) => plantById[id] || (chars[id] && chars[id].plant) || species[id] || null;

  async function sync() {
    if (syncing) return null;
    syncing = true;
    const mine = gen;
    try {
      const r = await Api.call({ action: 'sync', from: total, epoch });
      if (mine !== gen) return null;          // 途中で使う人が変わった
      if (!r.ok) return r;
      if (r.epoch !== epoch || r.from === 0) rows = [];
      epoch = r.epoch;
      total = r.total;
      rows = rows.concat(r.rows);
      status = { authed: r.authed, event: r.event, member: r.member, gen: r.gen, code: r.code, queue: r.queue };
      const m = build();
      listeners.forEach((fn) => fn(m));
      return r;
    } finally { if (mine === gen) syncing = false; }
  }
  // 見える範囲が変わったとき（ログイン・使う人の切り替え・イベント参加）は、最初から読み直す
  function reset() { gen++; syncing = false; rows = []; total = 0; status = {}; Object.keys(photos).forEach((k) => delete photos[k]); Object.keys(photoWait).forEach((k) => delete photoWait[k]); }
  async function syncNow() {
    for (let i = 0; i < 40; i++) {
      const r = await sync();
      if (r !== null) return r;
      await new Promise((res) => setTimeout(res, 250));
    }
    return null;
  }

  // 観察の状態
  //   confirmed: 人が確定  free: 人が候補にない名前を入れた  unknown: 人が「わからない」とした
  //   ai: AIが高い確信で判定（まだ人は見ていない）  review: AIが自信なし  none: 候補に一致なし  error: AIが失敗
  function stateOf(o) {
    if (o.confirm) {
      if (o.confirm.plant === 'FREE') return 'free';
      return o.confirm.plant ? 'confirmed' : 'unknown';
    }
    const s = o.ai && o.ai.status;
    return s === 'identified' ? 'ai' : (s || 'error');
  }

  function build() {
    const people = {}, obs = {}, order = [], hidden = {}, deleted = {}, conf = {};
    species = {}; chars = {};
    rows.forEach((r) => {   // 先に、図鑑にない植物の名前とできたキャラを集める
      let d; try { d = JSON.parse(r[5] || '{}'); } catch (e) { return; }
      const sp = d.ai && d.ai.species;
      if (sp) species[sp.id] = { id: sp.id, name: sp.name, sci: sp.sci, family: sp.family, summary: '', traits: '', hint: '', habitats: [] };
      if (String(r[3]) === 'char') { if (d.status === 'ready') chars[r[4]] = d; else if (d.status !== 'failed') delete chars[r[4]]; }
    });
    rows.forEach((r) => {
      const ts = Number(r[0]), pid = String(r[1]), name = String(r[2]), kind = String(r[3]), key = String(r[4]);
      let d; try { d = JSON.parse(r[5] || '{}'); } catch (e) { return; }
      if (kind === 'join') people[pid] = { pid, name, icon: d.icon || '🌿', ts };
      else if (kind === 'obs') { obs[key] = Object.assign({ id: key, pid, name, ts }, d); order.push(key); }
      else if (kind === 'confirm') conf[key] = Object.assign({ by: pid, ts }, d);
      else if (kind === 'del') deleted[key] = true;
      else if (kind === 'hide') hidden[key] = !!d.hidden;
    });
    const list = [];
    order.forEach((id) => {
      if (deleted[id]) return;
      const o = obs[id];
      o.confirm = conf[id] || null;
      o.hidden = !!hidden[id];
      o.icon = (people[o.pid] && people[o.pid].icon) || '🌿';
      o.name = (people[o.pid] && people[o.pid].name) || o.name;
      o.state = stateOf(o);
      // 表示する植物：確定があればそれ、なければAIの第1候補（確信が高いときだけ「判定」、それ以外は「候補」）
      const pid = o.confirm ? (o.confirm.plant === 'FREE' ? null : o.confirm.plant) : (o.ai && o.ai.primary);
      o.plantId = pid || null;
      o.plant = pid ? plant(pid) : null;
      o.label = o.state === 'free' ? o.confirm.free : o.plant ? o.plant.name : (o.state === 'none' ? '候補なし' : o.state === 'error' ? '判定待ち' : '未同定');
      o.found = o.state === 'confirmed' || o.state === 'ai' || o.state === 'free'; // 図鑑に数えるもの
      list.push(o);
    });
    return { people, obs: list, visible: list.filter((o) => !o.hidden), total: rows.length, chars, status };
  }

  // ---- 写真 ----
  let running = 0; const waiting = [];
  function limited(fn) {
    return new Promise((resolve) => {
      const go = () => { running++; fn().then((r) => { running--; resolve(r); if (waiting.length) waiting.shift()(); }); };
      if (running < 4) go(); else waiting.push(go);
    });
  }
  function photo(id) {
    if (photos[id]) return Promise.resolve(photos[id]);
    if (!photoWait[id]) {
      photoWait[id] = limited(() => Api.call({ action: 'photo', id })).then((r) => {
        if (r.ok && r.data) photos[id] = r.data; else delete photoWait[id];
        return photos[id] || '';
      });
    }
    return photoWait[id];
  }
  const setPhoto = (id, data) => { photos[id] = data; };
  const cachedPhoto = (id) => photos[id] || '';
  function fillPhotos(root) {
    (root || document).querySelectorAll('img[data-photo]:not([src])').forEach((img) => {
      const id = img.dataset.photo;
      if (photos[id]) { img.src = photos[id]; return; }
      if (img._loading) return;
      img._loading = true;
      photo(id).then((d) => { img._loading = false; if (d) img.src = d; });
    });
  }

  const onChange = (fn) => listeners.push(fn);
  const forceRebuild = () => { const m = build(); listeners.forEach((fn) => fn(m)); };

  // 図鑑用：位置と月から候補を出す（サーバーと同じ narrow.js）。found = 図鑑に載った植物ID の集合
  function guide(lat, lng, month) {
    const data = { plants, zones };
    const rec = {};
    const m = build();
    m.obs.forEach((o) => { if (o.found && o.plantId && o.month === month) rec[o.plantId] = (rec[o.plantId] || 0) + 1; });
    return Narrow.candidates(data, lat, lng, month, {}, 30);
  }

  return { loadData, plant, reset, sync, syncNow, onChange, build, photo, setPhoto, cachedPhoto, fillPhotos, forceRebuild, guide,
    get plants() { return plants; }, get zones() { return zones; } };
})();

// 共通の小物
window.U = {
  esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  hm: (ts) => { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); },
  toast(msg, err) {
    const t = document.createElement('div');
    t.className = 'toast' + (err ? ' err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), err ? 4500 : 2200);
  },
  dist(aLat, aLng, bLat, bLng) {
    const R = 6371000, r = Math.PI / 180;
    const x = (bLng - aLng) * r * Math.cos((aLat + bLat) / 2 * r), y = (bLat - aLat) * r;
    return Math.sqrt(x * x + y * y) * R;
  },
  newId() { return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
};
