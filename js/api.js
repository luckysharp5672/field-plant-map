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
    clearAll: () => {
      LS.del('mock.rows');
      try { Object.keys(localStorage).filter((k) => k.indexOf('mock.ph.') === 0).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* */ }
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
      if (r < 0.15) return JSON.stringify({ primary_id: 'NONE', secondary_id: null, confidence: 'none', reason: '（模擬）一致なし' });
      const i = Math.floor(Math.random() * 4);
      return JSON.stringify({ primary_id: ids[i], secondary_id: ids[i + 1], confidence: r < 0.6 ? 'high' : 'medium', reason: '（模擬）' + (r < 0.6 ? '特徴が一致' : '似ている') });
    }
  };
  function mockCall(req) {
    if (!mockReady) {
      // 模擬モードは手元確認専用。公開する web/ には gas/ を含めないので本番では読まれない
      mockReady = Promise.all([fetch('data/plants.json').then((r) => r.json()), fetch('data/zones.json').then((r) => r.json())])
        .then(([p, z]) => { mockData = { plants: p.plants, zones: z.zones }; })
        .then(() => loadScript('../gas/src/config.js'))
        .then(() => loadScript('../gas/src/identify.js'))
        .then(() => loadScript('../gas/src/logic.js'));
    }
    return mockReady.then(() => new Promise((res) => {
      setTimeout(() => {
        try { res(JSON.parse(JSON.stringify(window.Logic.dispatch(req, MockStore)))); }
        catch (e) { res({ ok: false, error: e.message }); }
      }, req.action === 'observe' ? 900 + Math.random() * 700 : 120 + Math.random() * 200);
    }));
  }

  // ---- 本番 ----
  async function realCall(req, tries) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), req.action === 'observe' ? 60000 : 20000);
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
  function call(req) { return MOCK ? mockCall(req) : realCall(req, 1); }

  return { call, MOCK, LS, loadScript };
})();
