// ============================================================
// サーバーとのやりとり（field-log の api.js から流用、2026-12-06）
//   本番：GAS ウェブアプリに POST（text/plain にしてCORSの事前確認を避ける）
//   模擬：API_URL が空、または ?mock のとき。../gas/src の同じロジックを localStorage で動かす
//         AI は本物を呼ばず、候補の上位から選んだ「それらしい」返事を作る
// ============================================================
window.Api = (function () {
  const cfg = window.APP_CONFIG || {};
  const params = new URLSearchParams(location.search);
  const MOCK = !cfg.API_URL || params.has('mock');

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } }
  };

  // ---- 模擬バックエンド ----
  let mockReady = null;
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src));
      document.head.appendChild(s);
    });
  }
  let mockData = null;
  const MockStore = {
    readRows: () => LS.get('mock.rows', []),
    appendRow: (row) => { const r = LS.get('mock.rows', []); r.push(row); LS.set('mock.rows', r); },
    clearAll: (keep) => {
      LS.del('mock.rows');
      try { Object.keys(localStorage).filter((k) => k.indexOf('mock.ph.') === 0 && (keep || []).indexOf(k.slice(8)) < 0).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* */ }
    },
    hash: (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return 'm' + (h >>> 0).toString(36); },
    fails: {}, failCount(k, add) { this.fails[k] = (this.fails[k] || 0) + (add || 0); return this.fails[k]; },
    anyPlant: () => true,
    canGrow: () => true,
    // 模擬のキャラ作り：決まった形の返事と、図形で描いた絵
    genText: (system, text) => {
      const name = (text.match(/植物：(.*?)（/) || [])[1] || 'なぞの草';
      return JSON.stringify({ name_ja: name, family_ja: '', summary: '（模擬）' + name + 'の説明', traits: '（模擬）見分けるポイント', caution: '', personality: 'のんびりや（模擬）', habitats: ['grass', 'town'], flower: [4, 5],
        moves: ['はっぱビンタ', 'ねをはる', 'たねとばし', 'おおあばれ'].map((n) => ({ name: n, text: n + '！', learn: '（模擬）' + name + 'の知識' })),
        quiz: { q: name + 'はどれ？（模擬）', options: ['植物', '石', '雲'], answer: 0, learn: '（模擬）植物です。' }, look: 'mock' });
    },
    genImage: (prompt) => {
      const cv = document.createElement('canvas'); cv.width = 624; cv.height = 416;
      const g = cv.getContext('2d'), hue = [...prompt].reduce((a, c) => (a + c.charCodeAt(0) * 7) % 360, 0);
      g.fillStyle = '#fff'; g.fillRect(0, 0, 624, 416);
      [156, 468].forEach((x, side) => {
        g.lineWidth = 8; g.strokeStyle = '#1f3d22'; g.fillStyle = `hsl(${hue},55%,62%)`;
        g.beginPath(); g.ellipse(x, 270, 92, 100, 0, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#6fae4f'; g.beginPath(); g.ellipse(x - 40, 140, 26, 60, -0.6, 0, 7); g.ellipse(x + 40, 140, 26, 60, 0.6, 0, 7); g.fill(); g.stroke();
        if (!side) { g.fillStyle = '#1f3d22'; g.beginPath(); g.arc(x - 34, 250, 12, 0, 7); g.arc(x + 14, 250, 12, 0, 7); g.fill(); }
      });
      return cv.toDataURL('image/png');
    },
    getState: () => LS.get('mock.state', null),
    setState: (s) => s ? LS.set('mock.state', s) : LS.del('mock.state'),
    putPhoto: (id, data) => { LS.set('mock.ph.' + id, data); },
    getPhoto: (id) => LS.get('mock.ph.' + id, ''),
    withLock: (fn) => fn(),
    getData: () => mockData,
    // 模擬の AI：写真は見ずに、上位の候補から選ぶ。ときどき「要確認」「該当なし」を返して、画面の分岐を試せるようにする
    callAi: (req) => {
      const r = Math.random(), ids = req.ids;
      if (params.has('aifail')) throw new Error('AI HTTP 500（模擬）');
      if (req.open && (params.has('newplant') || r > 0.8)) {   // 図鑑にない植物（?newplant で必ず）
        const sp = [['ウメ', 'Prunus mume'], ['ナンテン', 'Nandina domestica'], ['ビオラ', 'Viola tricolor']][Math.floor(Math.random() * 3)];
        const id = 'X_' + sp[1].toLowerCase().replace(/[^a-z]+/g, '_');
        return JSON.stringify({ primary_id: id, secondary_id: null, confidence: 'high', reason: '（模擬）図鑑にない植物', species: { id, name: sp[0], sci: sp[1], family: '' } });
      }
      if (r < 0.15) return JSON.stringify({ primary_id: 'NONE', secondary_id: null, confidence: 'none', reason: '（模擬）一致なし' });
      const i = Math.floor(Math.random() * 4);
      return JSON.stringify({ primary_id: ids[i], secondary_id: ids[i + 1], confidence: r < 0.6 ? 'high' : 'medium', reason: '（模擬）' + (r < 0.6 ? '特徴が一致' : '似ている') });
    }
  };
  function mockCall(req) {
    if (!mockReady) {
      // 模擬モードは手元確認専用。公開する web/ には gas/ を含めないので本番では読まれない
      mockReady = Promise.all([fetch('data/plants.json').then((r) => r.json()), fetch('data/zones.json').then((r) => r.json()), fetch('data/characters.json').then((r) => r.json())])
        .then(([p, z, c]) => { mockData = { plants: p.plants, zones: z.zones, base: c.characters.map((x) => x.id) }; })
        .then(() => loadScript('../gas/src/config.js'))
        .then(() => loadScript('../gas/src/identify.js'))
        .then(() => loadScript('../gas/src/grow.js'))
        .then(() => loadScript('../gas/src/logic.js'));
    }
    return mockReady.then(() => new Promise((res) => {
      setTimeout(() => {
        if (req.action === 'observe' || req.action === 'host.prepare' || req.action === 'host.char' || req.action === 'sync') setTimeout(mockGrow, 1500);
        try { res(JSON.parse(JSON.stringify(window.Logic.dispatch(req, MockStore)))); }
        catch (e) { res({ ok: false, error: e.message }); }
      }, req.action === 'observe' ? 900 + Math.random() * 700 : 120 + Math.random() * 200);
    }));
  }

  // 本番の1分ごとのトリガーの代わりに、1体ずつ作る
  function mockGrow() {
    const job = window.Grow.queue(MockStore.readRows(), mockData, 3)[0];
    if (job) window.Grow.run(job, MockStore, Date.now());
  }

  // ---- 本番 ----
  async function realCall(req, tries) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), req.action === 'observe' ? 90000 : 20000);
    try {
      const r = await fetch(cfg.API_URL, {
        method: 'POST', redirect: 'follow', signal: ctl.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(req)
      });
      return await r.json();
    } catch (e) {
      if (tries > 0) { await new Promise((r) => setTimeout(r, 800)); return realCall(req, tries - 1); }
      return { ok: false, error: '通信できませんでした（' + (e.name === 'AbortError' ? '時間切れ' : e.message) + '）', network: true };
    } finally { clearTimeout(timer); }
  }

  // observe は cid（記録ID）で二重登録を避けているので、通信の失敗は1回だけやり直してよい
  // ログイン中の人。pid を指定しない呼び出しには、この人の鍵を付ける
  let auth = { pid: '', token: '', key: '' };
  const setAuth = (a) => { auth = Object.assign({ pid: '', token: '', key: '' }, a); };
  function call(req) {
    const r = Object.assign({}, req);
    if (r.pid === undefined && auth.pid) r.pid = auth.pid;
    if (r.token === undefined && r.pid === auth.pid && auth.token) r.token = auth.token;
    if (r.key === undefined && auth.key) r.key = auth.key;
    return MOCK ? mockCall(r) : realCall(r, 1);
  }

  return { call, setAuth, MOCK, LS, loadScript };
})();
