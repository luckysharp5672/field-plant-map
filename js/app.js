// ============================================================
// 画面すべて（スマホ用。?host を付けると「管理」タブが増える）
//   タブ：撮る／地図／ずかん／きろく（じぶんの分）／管理（?host のみ）
// ============================================================
window.App = (function () {
  const C = window.CONTENT;
  const P = new URLSearchParams(location.search);
  const AS = (P.get('as') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12);
  const HOST = P.has('host');
  const LS = { get: (k, d) => Api.LS.get(k + AS, d), set: (k, v) => Api.LS.set(k + AS, v) };
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = U.esc;

  let pid = LS.get('pid', '');
  if (!pid) { pid = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); LS.set('pid', pid); }
  let tab = LS.get('tab', 'shoot');
  let model = null, joinIcon = C.ICONS[Math.floor(Math.random() * C.ICONS.length)];
  let lastGps = LS.get('gps', null);   // {lat,lng,acc,at}
  let busy = false, pendingN = 0, current = null; // current: 直近に撮った観察の id
  let map = null, layer = null, mapFilter = { plant: '', who: '' };
  let hostKey = '';
  const GAME = Api.MOCK || P.has('game'); // くさのこ（試作）。本番では ?game を付けたときだけ

  function me() { return model && model.people[pid]; }

  async function start(app) {
    app.innerHTML = `<header class="top"><span class="ttl">🌿 ${esc(C.TITLE)}</span><span class="me" id="me"></span></header>
      <main id="main"><p class="muted">読み込み中…</p></main>
      <nav class="nav" id="nav" hidden></nav><div id="sheet"></div>`;
    try { await Model.loadData(); if (GAME) await Kusa.load(); } catch (e) { $('#main').innerHTML = '<div class="card"><h3>データを読めません</h3><p>' + esc(e.message) + '</p></div>'; return; }
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); flush(); } });
    Model.onChange((m) => { model = m; update(); });
    await poll(true);
    setInterval(() => { if (!document.hidden) { poll(); flush(); } }, 10000);
    flush();
    warmGps();
  }

  async function poll(first) {
    const r = await Model.sync();
    if (r && !r.ok && first) $('#main').innerHTML = `<div class="card"><h3>つながりません</h3><p>${esc(r.error)}</p><button class="btn block" data-x="reload">もう一度</button></div>`;
  }

  function tabs() {
    const t = [['shoot', '📷', '撮る'], ['map', '🗺️', '地図'], ['guide', '📖', 'ずかん'], ['mine', '🗂️', 'きろく']];
    if (GAME) t.push(['game', '🌱', 'なかま']);
    if (HOST) t.push(['host', '⚙️', '管理']);
    return t;
  }
  function update() {
    if (!me()) { if (!$('#joincard')) renderJoin(); return; }
    const nav = $('#nav');
    nav.hidden = false;
    nav.style.gridTemplateColumns = `repeat(${tabs().length},1fr)`;
    nav.innerHTML = tabs().map(([k, ic, t]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}"><span class="ic">${ic}</span>${t}</button>`).join('');
    $('#me').textContent = me().icon + ' ' + me().name;
    if (tab === 'shoot') renderShoot();
    else if (tab === 'map') renderMap();
    else if (tab === 'guide') renderGuide();
    else if (tab === 'mine') renderMine();
    else if (tab === 'game' && GAME) renderGame();
    else if (tab === 'host' && HOST) renderHost();
    else renderShoot();
    refreshSheet();
  }
  function setTab(t) { tab = t; LS.set('tab', t); if (map) { map.remove(); map = null; } $('#main').innerHTML = ''; $('#main')._html = ''; update(); window.scrollTo(0, 0); }
  function setMain(html) {
    const m = $('#main');
    if (m._html === html) return;
    const y = window.scrollY; m._html = html; m.innerHTML = html; window.scrollTo(0, y); Model.fillPhotos(m);
  }

  // ---------- 参加登録 ----------
  function renderJoin(taken) {
    $('#nav').hidden = true;
    $('#main').innerHTML = `<div class="card" id="joincard"><p class="kicker">${esc(C.SUB)}</p>
      <h2>歩きながら見つけた植物を、<br>みんなの地図に</h2>
      <p>植物を撮ると、その場所とこの季節に見られる植物の中から名前の候補が出ます。見つけた場所は地図にピンで残ります。</p>
      <label class="lbl">ニックネーム</label><input id="jname" maxlength="20" placeholder="例：いしころ" autocomplete="nickname">
      <label class="lbl">アイコン</label>
      <div class="icons">${C.ICONS.map((ic) => `<button class="ico ${ic === joinIcon ? 'on' : ''}" data-icon="${ic}">${ic}</button>`).join('')}</div>
      ${taken ? `<div class="warn"><b>「${esc(taken)}」さんは登録ずみです。</b><br>前に登録したご本人ですか？<div class="row2"><button class="btn" data-x="claim">はい、私です</button><button class="btn ghost" data-x="other">別の人です</button></div></div>` : ''}
      <button class="btn block big" data-x="join">はじめる</button>
      <p class="muted small">写真は、植物の判定のために外部のサービス（Pl@ntNet）へ送られます。人の顔は写さないようにしてください。</p></div>`;
    if (taken) $('#jname').value = taken;
  }
  async function join(claim) {
    const name = $('#jname').value.trim();
    if (!name) { U.toast('ニックネームを入れてください', true); return; }
    const r = await Api.call({ action: 'join', pid, name, icon: joinIcon, claim: !!claim });
    if (!r.ok) { if (r.taken) renderJoin(name); else U.toast(r.error, true); return; }
    if (r.pid !== pid) { pid = r.pid; LS.set('pid', pid); }
    $('#main').innerHTML = '';
    await Model.syncNow();
  }

  // ---------- 位置 ----------
  function getGps(timeout) {
    return new Promise((res) => {
      if (!navigator.geolocation) { res(null); return; }
      navigator.geolocation.getCurrentPosition((p) => {
        lastGps = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() };
        LS.set('gps', lastGps); res(lastGps);
      }, () => res(null), { enableHighAccuracy: true, timeout: timeout || 10000, maximumAge: 20000 });
    });
  }
  function warmGps() { getGps(15000); }

  // ---------- 撮る ----------
  function renderShoot() {
    const m = $('#main');
    if (m.querySelector('#shoot')) { updateShootStatus(); return; }
    m.innerHTML = `<div id="shoot">
      <section class="card"><h3>植物を撮る</h3>
        <label class="photopick big" id="pickbtn"><input type="file" accept="image/*" capture="environment" id="fphoto" hidden>📷 撮る・えらぶ</label>
        <p class="muted small">葉・花・実など、特徴がわかる部分をアップで。1回に1枚。</p>
        <p class="muted small">植物の判定：<a href="https://my.plantnet.org/" target="_blank" rel="noopener">Powered by Pl@ntNet</a></p>
        <div id="gpsline" class="muted small"></div>
      </section>
      <div id="pendingbox"></div>
      <div id="resultbox"></div></div>`;
    updateShootStatus();
  }
  function updateShootStatus() {
    const g = $('#gpsline');
    if (g) g.innerHTML = lastGps && Date.now() - lastGps.at < 300000 ? `<span class="ok">📍 位置OK（誤差 約${Math.round(lastGps.acc)}m）</span>` : '📍 撮るときに位置も取ります（許可してください）';
    const pb = $('#pendingbox');
    if (pb) pb.innerHTML = pendingN ? `<div class="card pend">⏳ 送信待ち ${pendingN}件<br><small>電波が戻ると自動で送ります。</small> <button class="btn small ghost" data-x="flush">いま送る</button></div>` : '';
    const rb = $('#resultbox');
    if (rb && current) {
      const o = model && model.obs.find((x) => x.id === current.id);
      rb.innerHTML = o ? resultCard(o) : current.result ? resultCardRaw(current) : '';
      Model.fillPhotos(rb);
    } else if (rb) rb.innerHTML = '';
  }

  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      let max = 1024, q = 0.78, out = '';
      for (let k = 0; k < 6; k++) {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        out = cv.toDataURL('image/jpeg', q);
        if (out.length < 330000) break;
        max = Math.round(max * 0.8); q = Math.max(0.5, q - 0.06);
      }
      return out;
    } finally { URL.revokeObjectURL(url); }
  }

  async function onPhoto(file) {
    if (busy) return;
    busy = true;
    const rb = $('#resultbox');
    rb.innerHTML = '<div class="card center"><p>📷 写真を小さくしています…</p></div>';
    try {
      const photo = await shrink(file);
      rb.innerHTML = '<div class="card center"><p>📍 位置を確かめています…</p></div>';
      const at = Date.now();
      const g = (lastGps && at - lastGps.at < 60000) ? lastGps : await getGps(8000);
      const item = { cid: U.newId(), pid, photo, lat: g ? g.lat : null, lng: g ? g.lng : null, acc: g ? g.acc : null, at };
      await Queue.put(item);
      Model.setPhoto(item.cid, photo);
      rb.innerHTML = '<div class="card center"><p>🔍 判定しています…</p><p class="muted small">電波が弱いときは「送信待ち」になります。</p></div>';
      await flush(item.cid);
    } catch (e) { U.toast('写真を読み込めませんでした', true); rb.innerHTML = ''; }
    busy = false;
  }

  let flushing = false;
  async function flush(focusCid) {
    if (flushing || !me()) return;
    flushing = true;
    try {
      const items = await Queue.all();
      pendingN = items.length;
      for (const it of items) {
        const r = await Api.call({ action: 'observe', pid, cid: it.cid, photo: it.photo, lat: it.lat, lng: it.lng, acc: it.acc, at: it.at });
        if (r.network) break;                       // 電波がない：残して次の機会に
        if (!r.ok) {                                 // 受け付けられない（上限・形式など）：残しても直らないので消して知らせる
          await Queue.remove(it.cid); U.toast(r.error || '送れませんでした', true); continue;
        }
        await Queue.remove(it.cid);
        if (typeof focusCid !== 'string' || focusCid === it.cid) current = { id: it.cid, result: r.result, cands: r.cands };
      }
      pendingN = (await Queue.all()).length;
    } finally { flushing = false; }
    await Model.syncNow();
    if (tab === 'shoot') update();
  }

  // 結果カード（サーバーに保存した観察をまとめ直したもの）
  function plantCard(p, full) {
    if (!p) return '';
    return `<div class="plant"><h4>${esc(p.name)} <small>${esc(p.sci)}・${esc(p.family)}</small></h4><p>${esc(p.summary)}</p>
      ${full ? `<p><b>見分けるポイント</b><br>${esc(p.traits)}</p>${p.caution ? `<p class="caution">⚠️ ${esc(p.caution)}</p>` : ''}` : ''}</div>`;
  }
  function stateTag(o) { const s = C.STATE[o.state] || C.STATE.error; return `<span class="stag" style="--c:${s.color}">${s.icon} ${s.label}</span>`; }
  function resultCardRaw(cur) { return `<div class="card"><p>保存しました。しばらくして表示されます…</p></div>`; }
  function resultCard(o) {
    const ai = o.ai || {};
    const first = Model.plant(ai.primary), second = Model.plant(ai.secondary);
    let head = '';
    if (o.state === 'confirmed' || o.state === 'free') head = `<p class="ok"><b>${esc(o.label)}</b> で確定しました</p>`;
    else if (ai.status === 'identified') head = `<p>🤖 <b>${esc(first ? first.name : '')}</b> のようです <small class="muted">（${esc(ai.reason)}）</small></p>`;
    else if (ai.status === 'review') head = `<p>❓ <b>${esc(first ? first.name : '')}</b> かもしれません <small class="muted">（${esc(ai.reason)}）</small></p>`;
    else if (ai.status === 'none') head = '<p>この場所・季節の候補には一致するものがありませんでした。<br>下から探すか、名前を入れて残せます。</p>';
    else head = '<p>判定できませんでした（通信または AI の不調）。ピンだけ保存しています。あとで下から選べます。</p>';
    const shown = o.plant || first;
    return `<section class="card result">
      <div class="rhead">${o.photo ? `<img class="ph" data-photo="${o.id}" ${Model.cachedPhoto(o.id) ? `src="${Model.cachedPhoto(o.id)}"` : ''} alt="">` : ''}<div>${stateTag(o)}<div class="muted small">${U.hm(o.at)}${o.lat != null ? ' 📍' : ' （位置なし）'}</div></div></div>
      ${head}${GAME && o.pid === pid && o.found && Kusa.has(o.plantId) ? '<button class="btn block big" data-tab="game">🌱 くさのこに会う</button>' : ''}${plantCard(shown, true)}
      ${choiceButtons(o, ai, first, second)}
    </section>`;
  }
  function choiceButtons(o, ai, first, second) {
    const b = [];
    if (first && !(o.confirm && o.confirm.plant === first.id)) b.push(`<button class="btn" data-confirm="${o.id}" data-plant="${first.id}">${esc(first.name)} で確定</button>`);
    if (second && !(o.confirm && o.confirm.plant === second.id)) b.push(`<button class="btn ghost" data-confirm="${o.id}" data-plant="${second.id}">${esc(second.name)} にする</button>`);
    b.push(`<button class="btn ghost" data-x="pick" data-id="${o.id}">ほかの候補から選ぶ</button>`);
    b.push(`<button class="btn ghost" data-x="free" data-id="${o.id}">名前を自分で入れる</button>`);
    if (o.state !== 'unknown') b.push(`<button class="link small" data-confirm="${o.id}" data-plant="">わからない</button>`);
    return `<div class="choices">${b.join('')}</div>`;
  }

  // ---------- 詳細シート（地図・きろくから開く） ----------
  let sheetId = null;
  function openSheet(id) { sheetId = id; refreshSheet(); }
  function closeSheet() { sheetId = null; $('#sheet').innerHTML = ''; }
  function refreshSheet() {
    if (!sheetId || !model) return;
    const o = model.obs.find((x) => x.id === sheetId);
    if (!o) { closeSheet(); return; }
    const ai = o.ai || {};
    const first = Model.plant(ai.primary), second = Model.plant(ai.secondary);
    const mine = o.pid === pid;
    $('#sheet').innerHTML = `<div class="sheet" data-x="closesheet"><div class="sheetbox" data-stop="1">
      <div class="rhead"><img class="ph" data-photo="${o.id}" ${Model.cachedPhoto(o.id) ? `src="${Model.cachedPhoto(o.id)}"` : ''} alt=""><div>${stateTag(o)}<b class="big2">${esc(o.label)}</b><div class="muted small">${esc(o.icon)} ${esc(o.name)}・${U.hm(o.at)}</div></div></div>
      ${plantCard(o.plant, true)}
      ${ai.reason ? `<p class="muted small">AIの見立て：${esc(ai.reason)}</p>` : ''}
      ${choiceButtons(o, ai, first, second)}
      <div class="row2">${mine ? `<button class="link small" data-del="${o.id}">この記録を消す</button>` : '<span></span>'}<button class="btn ghost small" data-x="closesheet">閉じる</button></div>
    </div></div>`;
    Model.fillPhotos($('#sheet'));
  }

  // 候補から選ぶ／名前を入れる（ダイアログ代わりに下のシートを入れ替える）
  function pickList(id) {
    const o = model.obs.find((x) => x.id === id);
    const ids = (o && o.cands) || Model.plants.map((p) => p.id);
    const list = ids.map((i) => Model.plant(i)).filter(Boolean);
    $('#sheet').innerHTML = `<div class="sheet" data-x="closesheet"><div class="sheetbox" data-stop="1"><h3>どれに近い？</h3>
      <input id="pickq" placeholder="名前で絞り込む" autocomplete="off">
      <div class="picklist" id="picklist">${pickItems(list, id, '')}</div>
      <label class="muted small"><input type="checkbox" id="pickall"> 全部の植物から探す</label>
      <button class="btn ghost block" data-x="closesheet">やめる</button></div></div>`;
    const redraw = () => {
      const q = $('#pickq').value.trim(), all = $('#pickall').checked;
      const base = all ? Model.plants : list;
      $('#picklist').innerHTML = pickItems(base, id, q);
    };
    $('#pickq').addEventListener('input', redraw); $('#pickall').addEventListener('change', redraw);
  }
  function pickItems(list, id, q) {
    const f = list.filter((p) => !q || p.name.indexOf(q) >= 0);
    return f.map((p) => `<button class="pickitem" data-confirm="${id}" data-plant="${p.id}"><b>${esc(p.name)}</b><small>${esc(p.hint)}</small></button>`).join('') || '<p class="muted">見つかりません</p>';
  }
  function freeForm(id) {
    $('#sheet').innerHTML = `<div class="sheet" data-x="closesheet"><div class="sheetbox" data-stop="1"><h3>名前を入れる</h3>
      <input id="freename" maxlength="20" placeholder="例：ナントカソウ（わかる範囲で）">
      <button class="btn block" data-x="freesave" data-id="${id}">これで残す</button>
      <button class="btn ghost block" data-x="closesheet">やめる</button></div></div>`;
  }
  async function confirm(id, plant, free) {
    const r = await Api.call({ action: 'confirm', pid, id, plant, free: free || '' });
    if (!r.ok) { U.toast(r.error || '保存できませんでした', true); return; }
    U.toast('保存しました');
    await Model.syncNow();
    if (sheetId) sheetId = null;
    closeSheet(); update();
  }

  // ---------- 地図 ----------
  const PIN = (o) => (C.STATE[o.state] || C.STATE.error).color;
  function renderMap() {
    const m = $('#main');
    if (!m.querySelector('#mapbox')) {
      m.innerHTML = `<div class="mapbar"><select id="fplant"></select><select id="fwho"></select></div><div id="mapbox"></div>
        <div class="legend">${['confirmed', 'ai', 'review', 'free', 'unknown'].map((k) => `<span><i style="background:${C.STATE[k].color}"></i>${C.STATE[k].label}</span>`).join('')}</div><p class="muted small center" id="mapcount"></p>`;
      const gsi = (id, ext, o) => L.tileLayer(`https://cyberjapandata.gsi.go.jp/xyz/${id}/{z}/{x}/{y}.${ext}`, Object.assign({ attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank">地理院タイル</a>', maxZoom: 18 }, o || {}));
      map = L.map('mapbox', { zoomControl: true }).setView(window.APP_CONFIG.HOME, 15);
      gsi('pale', 'png').addTo(map);
      layer = L.layerGroup().addTo(map);
      $('#fplant').addEventListener('change', (e) => { mapFilter.plant = e.target.value; drawPins(true); });
      $('#fwho').addEventListener('change', (e) => { mapFilter.who = e.target.value; drawPins(true); });
      map._fit = true;
      setTimeout(() => map.invalidateSize(), 50);
    }
    // フィルターの選択肢
    const plantsFound = {}; model.visible.forEach((o) => { if (o.plantId) plantsFound[o.plantId] = o.label; });
    $('#fplant').innerHTML = '<option value="">すべての植物</option>' + Object.keys(plantsFound).map((k) => `<option value="${k}" ${mapFilter.plant === k ? 'selected' : ''}>${esc(plantsFound[k])}</option>`).join('');
    $('#fwho').innerHTML = '<option value="">みんな</option>' + Object.values(model.people).map((p) => `<option value="${p.pid}" ${mapFilter.who === p.pid ? 'selected' : ''}>${esc(p.icon + ' ' + p.name)}</option>`).join('');
    drawPins(false);
  }
  function drawPins(fit) {
    if (!map) return;
    layer.clearLayers();
    const list = model.visible.filter((o) => o.lat != null && (!mapFilter.plant || o.plantId === mapFilter.plant) && (!mapFilter.who || o.pid === mapFilter.who));
    const pts = [];
    list.forEach((o) => {
      const mk = L.circleMarker([o.lat, o.lng], { radius: 11, color: '#fff', weight: 2, fillColor: PIN(o), fillOpacity: 0.95 }).addTo(layer);
      mk.bindTooltip(esc(o.label), { direction: 'top' });
      mk.on('click', () => openSheet(o.id));
      pts.push([o.lat, o.lng]);
    });
    if (lastGps) L.circleMarker([lastGps.lat, lastGps.lng], { radius: 6, color: '#1E5081', fillColor: '#6AB4C4', fillOpacity: 1, weight: 2 }).addTo(layer);
    $('#mapcount').textContent = `ピン ${list.length}件` + (model.visible.length - list.length > 0 ? `（位置なし・絞り込み外 ${model.visible.length - list.length}件）` : '');
    if ((fit || map._fit) && pts.length) { map.fitBounds(pts, { padding: [40, 40], maxZoom: 17 }); map._fit = false; }
  }

  // ---------- ずかん（いまの場所・月で見られそうな植物） ----------
  function renderGuide() {
    const g = lastGps && Date.now() - lastGps.at < 3600000 ? lastGps : null;
    const now = new Date(), month = now.getMonth() + 1;
    const ctx = Model.guide(g ? g.lat : null, g ? g.lng : null, month);
    const found = {};
    model.visible.forEach((o) => { if (o.found && o.plantId) found[o.plantId] = (found[o.plantId] || 0) + 1; });
    const n = ctx.list.filter((c) => found[c.id]).length;
    setMain(`<section class="card"><h3>いま ${month}月、${esc(ctx.zone.name)}</h3><p class="muted small">${esc(C.MONTH_HINT)} ${g ? '' : '（位置がまだわからないので広めに出しています）'}</p>
      <p><b>${n} / ${ctx.list.length}</b> 見つかりました</p></section>
      ${ctx.list.map((c) => {
        const p = Model.plant(c.id), f = found[c.id];
        return `<article class="dex ${f ? 'got' : ''}" data-plant-info="${c.id}"><div class="dexi">${f ? '🌿' : '？'}</div>
          <div><b>${f ? esc(p.name) : '？？？'}</b><span class="muted small"> ${esc(c.stage)}</span>
          <div class="small">${esc(c.hint)}</div></div><div class="dexn">${f ? '×' + f : ''}</div></article>`;
      }).join('')}`);
  }
  function plantInfo(id) {
    const p = Model.plant(id); if (!p) return;
    $('#sheet').innerHTML = `<div class="sheet" data-x="closesheet"><div class="sheetbox" data-stop="1">${plantCard(p, true)}
      <p class="muted small">見られる環境：${esc((p.habitats || []).map((h) => C.HABITAT[h]).join('・'))}</p>
      <button class="btn ghost block" data-x="closesheet">閉じる</button></div></div>`;
  }

  // ---------- きろく（自分の分） ----------
  function renderMine() {
    const list = model.obs.filter((o) => o.pid === pid).reverse();
    setMain(`<div class="feedhd"><b>じぶんの記録 ${list.length}件</b></div>
      ${list.map((o) => `<article class="dex got" data-open="${o.id}"><img class="th" data-photo="${o.id}" ${Model.cachedPhoto(o.id) ? `src="${Model.cachedPhoto(o.id)}"` : ''} alt="">
        <div><b>${esc(o.label)}</b> ${stateTag(o)}<div class="muted small">${U.hm(o.at)}${o.lat != null ? ' 📍' : ''}</div></div></article>`).join('') || '<p class="muted center">「撮る」から送ってみましょう</p>'}`);
  }

  // ---------- なかま（くさのこ。中身は js/game/） ----------
  function renderGame() {
    Kusa.render($('#main'), model.obs, pid, { pid, obs: () => model.obs, plant: Model.plant, store: LS, mock: Api.MOCK, month: Number(P.get('month')) || 0 });
  }

  // ---------- 管理（?host） ----------
  function renderHost() {
    if (!hostKey) {
      setMain(`<section class="card"><h3>管理</h3><input id="hkey" type="password" placeholder="パスコード"><button class="btn block" data-x="hostlogin">入る</button></section>`);
      return;
    }
    const all = model.obs, none = all.filter((o) => ['none', 'unknown', 'free', 'error'].includes(o.state));
    const cnt = {}; none.forEach((o) => { const k = (o.zone || '?') + ' / ' + o.month + '月'; cnt[k] = (cnt[k] || 0) + 1; });
    setMain(`<section class="card"><h3>集計</h3><p>観察 ${all.length}件・確定 ${all.filter((o) => o.state === 'confirmed').length}・AIのみ ${all.filter((o) => o.state === 'ai').length}・要確認 ${all.filter((o) => o.state === 'review').length}・未同定/名前入力 ${none.length}</p>
      <p class="muted small">DBに足したい候補（候補外だった地点と月）：</p>
      <ul>${Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).map((k) => `<li>${esc(k)}：${cnt[k]}件</li>`).join('') || '<li>なし</li>'}</ul></section>
      <section class="card"><h3>書き出し</h3><div class="row2"><button class="btn ghost" data-x="csv">CSV</button><button class="btn ghost" data-x="geojson">GeoJSON</button></div></section>
      <section class="card"><h3>記録（隠す）</h3>${all.slice().reverse().map((o) => `<div class="hrow"><span>${esc(o.icon)} ${esc(o.name)}・${esc(o.label)}</span><button class="btn small ghost" data-hide="${o.id}" data-h="${o.hidden ? 0 : 1}">${o.hidden ? '出す' : '隠す'}</button></div>`).join('')}</section>
      <section class="card"><h3>全消去</h3><button class="btn ghost block" data-x="reset">全データを消す</button></section>`);
  }
  function finalName(o) { return o.state === 'free' ? o.confirm.free : (o.plant ? o.plant.name : ''); }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  function exportCsv() {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const head = ['id', '観察者', '撮影日時', '緯度', '経度', '誤差m', 'ゾーン', '月', '状態', '植物', 'AI第1候補', 'AI確信', 'AI理由'];
    const lines = [head.map(q).join(',')].concat(model.obs.map((o) => [o.id, o.name, new Date(o.at).toISOString(), o.lat, o.lng, o.acc, o.zone, o.month, (C.STATE[o.state] || {}).label, finalName(o), (Model.plant(o.ai && o.ai.primary) || {}).name, o.ai && o.ai.conf, o.ai && o.ai.reason].map(q).join(',')));
    download('plant-observations.csv', '﻿' + lines.join('\r\n'), 'text/csv');
  }
  function exportGeo() {
    const f = model.obs.filter((o) => o.lat != null).map((o) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [o.lng, o.lat] }, properties: { id: o.id, observer: o.name, at: new Date(o.at).toISOString(), plant: finalName(o), state: o.state, zone: o.zone, month: o.month } }));
    download('plant-observations.geojson', JSON.stringify({ type: 'FeatureCollection', features: f }), 'application/geo+json');
  }

  // ---------- イベント ----------
  async function onChange(e) {
    if (e.target.id === 'fphoto' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; onPhoto(f); }
  }
  async function onClick(e) {
    const t = e.target;
    const q = (s) => t.closest(s);
    if (q('[data-stop]') && !q('[data-x],[data-confirm],[data-del],[data-tab]') ) return;
    if (q('[data-icon]')) { joinIcon = q('[data-icon]').dataset.icon; document.querySelectorAll('.ico').forEach((b) => b.classList.toggle('on', b.dataset.icon === joinIcon)); return; }
    if (q('[data-tab]')) { setTab(q('[data-tab]').dataset.tab); return; }
    if (q('[data-confirm]')) { const b = q('[data-confirm]'); await confirm(b.dataset.confirm, b.dataset.plant, ''); return; }
    if (q('[data-open]')) { openSheet(q('[data-open]').dataset.open); return; }
    if (q('[data-plant-info]')) { plantInfo(q('[data-plant-info]').dataset.plantInfo); return; }
    if (q('[data-del]')) {
      const id = q('[data-del]').dataset.del;
      if (!window.confirm('この記録を消しますか？')) return;
      const r = await Api.call({ action: 'del', pid, id });
      if (!r.ok) U.toast(r.error, true); else { closeSheet(); if (current && current.id === id) current = null; await Model.syncNow(); }
      return;
    }
    if (q('[data-hide]')) { const b = q('[data-hide]'); await Api.call({ action: 'host.hide', key: hostKey, id: b.dataset.hide, hidden: b.dataset.h === '1' }); await Model.syncNow(); return; }
    const x = q('[data-x]'); if (!x) return;
    const k = x.dataset.x;
    if (k === 'reload') location.reload();
    else if (k === 'join') join(false);
    else if (k === 'claim') join(true);
    else if (k === 'other') { $('#jname').value = ''; renderJoin(); }
    else if (k === 'flush') flush();
    else if (k === 'closesheet') { if (e.target === x || x.tagName === 'BUTTON') closeSheet(); }
    else if (k === 'pick') pickList(x.dataset.id);
    else if (k === 'free') freeForm(x.dataset.id);
    else if (k === 'freesave') { const v = $('#freename').value.trim(); if (!v) { U.toast('名前を入れてください', true); return; } await confirm(x.dataset.id, 'FREE', v); }
    else if (k === 'hostlogin') { const key = $('#hkey').value; const r = await Api.call({ action: 'host.check', key }); if (r.ok) { hostKey = key; update(); } else U.toast(r.error || 'パスコードが違います', true); }
    else if (k === 'csv') exportCsv();
    else if (k === 'geojson') exportGeo();
    else if (k === 'reset') {
      const w = window.prompt('全データを消します。続けるなら RESET と入力');
      if (w !== 'RESET') return;
      const r = await Api.call({ action: 'host.reset', key: hostKey, confirm: 'RESET' });
      if (!r.ok) U.toast(r.error, true); else { U.toast('消しました'); await Model.syncNow(); }
    }
  }

  return { start };
})();
