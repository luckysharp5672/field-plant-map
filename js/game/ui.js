// ============================================================
// くさのこの画面（なかま一覧・誕生・引き継ぎ）。「なかま」タブの中身
//   中身は data/characters.json、絵は img/kusa/。簡単なバトルは battle.js、育てるのはゲームアプリ（godot/）
// ============================================================
window.Kusa = (function () {
  const esc = U.esc;
  let data = null, base = [], byId = {}, root = null, mine = [], opt = {};
  const art = {};   // AIのキャラの絵（sheet → {front, back}。読み込み中は null）

  async function load() {
    data = await fetch('data/characters.json').then((r) => r.json());
    base = data.characters;
    base.forEach((c) => { c.front = c.img + '_front.webp'; c.back = c.img + '_back.webp'; byId[c.id] = c; });
    document.addEventListener('click', onClick);
  }
  const has = (plantId) => !!byId[plantId];
  const key = (k) => 'kusa.' + k + '.' + opt.pid;
  const seen = () => opt.store.get(key('seen'), []);
  const demo = () => opt.store.get(key('demo'), []);

  // 手描きのキャラに、AI で作ったキャラを足す。絵は使うときに読み込んで、背景を抜く
  function merge(chars) {
    const list = base.slice();
    Object.keys(chars || {}).forEach((id) => {
      const ch = Object.assign({}, chars[id].ch), sheet = ch.sheet;
      if (base.some((c) => c.id === id) || !sheet) return;
      if (art[sheet]) { list.push(Object.assign(ch, art[sheet])); return; }
      if (art[sheet] === null) return;
      art[sheet] = null;
      Model.photo(sheet).then((d) => d ? Cutout.split(d) : null).then((a) => {
        if (a) { art[sheet] = a; redraw(); } else delete art[sheet];
      }).catch(() => { delete art[sheet]; });
    });
    data.characters = list;
    byId = {}; list.forEach((c) => { byId[c.id] = c; });
  }
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

  // 撮った記録から なかま を組み立てる（保存しない。記録が元）
  function collect(obs, pid) {
    const out = {};
    obs.filter((o) => o.pid === pid && o.found && has(o.plantId)).forEach((o) => {
      if (!out[o.plantId]) out[o.plantId] = { ch: byId[o.plantId], seed: o.id, at: o.at, count: 0 };
      out[o.plantId].count++;
    });
    demo().forEach((id) => { if (has(id) && !out[id]) out[id] = { ch: byId[id], seed: 'demo' + id, at: 0, count: 1, demo: true }; });
    return Object.values(out);
  }

  // 1体ごとの色合いと大きさ（最初に撮った記録で決まる）
  function look(n) { const h = n ? hash(n.seed) : 0; return n ? `filter:hue-rotate(${(h % 25) - 12}deg);--size:${0.92 + (h >> 8) % 17 / 100}` : ''; }
  const sprite = (ch, n, cls) => `<img class="kspr ${cls || ''}" loading="lazy" src="${ch.front}" alt="${esc(ch.name)}" style="${look(n)}">`;

  // ゲーム（Godot）へ持っていくコード。読むのは godot/scripts/core/roster.gd
  // pins は植物を見つけた場所（新しい順に 200 件まで）。btoa は日本語を扱えないので \u の形にする
  const pins = () => opt.obs().filter((o) => o.pid === opt.pid && o.found && o.lat != null && opt.plant(o.plantId))
    .sort((a, b) => b.at - a.at).slice(0, 200)
    .map((o) => ({ n: opt.plant(o.plantId).name, lat: +o.lat.toFixed(6), lng: +o.lng.toFixed(6), at: o.at }));
  const ascii = (s) => s.replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const code = () => 'KUSA1:' + btoa(ascii(JSON.stringify({ list: mine.map((n) => ({ id: n.ch.id, count: n.count, seed: n.seed })), pins: pins() })));

  function render(el, obs, pid, options) {
    root = el; opt = options; merge(options.chars); mine = collect(obs, pid);
    if (KusaBattle.active) { if (!el.querySelector('#kbattle')) KusaBattle.draw(); return; }
    const born = mine.find((n) => seen().indexOf(n.ch.id) < 0);
    const html = born ? birthHtml(born) : listHtml(obs, pid);
    if (el._html !== html) { el._html = html; el.innerHTML = html; }
  }
  function redraw() { if (!root || !root.isConnected || !root.querySelector('.kcard, .kbirth, #kbattle')) return; root._html = ''; render(root, opt.obs(), opt.pid, opt); }

  function birthHtml(n) {
    const p = opt.plant(n.ch.id);
    return `<section class="card center kbirth"><p class="kicker">たねから…</p>
      <div class="kstage"><span class="kseed">🌱</span>${sprite(n.ch, n, 'kpop')}</div>
      <h2>${esc(n.ch.name)}が 生まれた！</h2><p>${esc(n.ch.personality)}</p>
      <p class="small">${esc(p.summary)}</p>${p.caution ? `<p class="caution small">⚠️ ${esc(p.caution)}</p>` : ''}${note(n.ch)}
      <button class="btn block big" data-k="seen" data-id="${n.ch.id}">なかまにする</button></section>`;
  }

  const note = (ch) => ch.ai ? '<div class="small muted">🤖 AIが作ったキャラです。説明はまちがっていることがあります</div>' : '';
  function listHtml(obs, pid) {
    const seeds = obs.filter((o) => o.pid === pid && o.state === 'review').length;
    // 名前がわかったのに、キャラがまだできていない植物
    const eggs = [...new Set(obs.filter((o) => o.pid === pid && o.found && o.plantId && !has(o.plantId)).map((o) => o.plantId))];
    const card = (c) => {
      const n = mine.find((x) => x.ch.id === c.id), p = opt.plant(c.id) || {};
      if (!n) return `<article class="kcard locked"><div class="kface">？</div><div><b>？？？</b><div class="small muted">${esc(p.hint)}</div></div></article>`;
      return `<article class="kcard"><div class="kface">${sprite(c, n)}</div><div><b>${esc(c.name)}</b>${n.demo ? ' <span class="muted small">（見本）</span>' : ''}
        <div class="small">なかよし ${'♥'.repeat(Math.min(5, n.count))}</div>
        <div class="small muted">${esc(p.traits)}</div>${p.caution && c.ai ? `<div class="small caution">⚠️ ${esc(p.caution)}</div>` : ''}${note(c)}</div><button class="btn small" data-k="start" data-id="${c.id}">バトル</button></article>`;
    };
    // 仲間になった子を上に、まだの子（手がかり）を下に
    const owned = mine.map((n) => card(n.ch)).join('');
    const locked = base.filter((c) => !mine.some((n) => n.ch.id === c.id)).map(card).join('');
    const eggCards = opt.gen ? eggs.map((id) => `<article class="kcard locked"><div class="kface">🥚</div><div><b>${esc((opt.plant(id) || {}).name)}</b><div class="small muted">キャラを準備しています。しばらくするとここで生まれます</div></div></article>`).join('') : '';
    const take = mine.length ? `<section class="card"><h3>RPGアプリに連れていく（試作）</h3><p class="small">このコードをコピーして、RPG「くさのこの旅」（Android・PC）の「なかまを迎える」に貼ります。AIが作ったキャラは、まだ連れていけません。植物を見つけた場所も入るので、人に見せないでください。</p>
      <input id="kcode" readonly value="${code()}"><button class="btn block" data-k="copy">コードをコピー</button></section>` : '';
    return `<section class="card"><h3>なかま ${mine.length}体</h3>
      <p class="small">植物を撮って名前がわかると、キャラが生まれます。</p>${seeds ? `<p class="small">🌰 なぞのたねが ${seeds}こ。「きろく」で名前を確定すると芽を出します。</p>` : ''}</section>${eggCards}${owned}${take}${locked}
      ${opt.mock && base.some((c) => !mine.some((n) => n.ch.id === c.id)) ? '<button class="btn ghost block" data-k="demo">（模擬モード）見本を呼ぶ</button>' : ''}`;
  }

  async function copy() {
    const input = root.querySelector('#kcode');
    input.select();
    try { await navigator.clipboard.writeText(input.value); U.toast('コピーしました'); }
    catch (e) { U.toast('長押しでコピーしてください', true); }
  }

  function onClick(ev) {
    const t = ev.target.closest('[data-k]'); if (!t || !root) return;
    const k = t.dataset.k;
    if (k === 'seen') { opt.store.set(key('seen'), seen().concat(t.dataset.id)); redraw(); }
    else if (k === 'demo') {
      const ids = base.map((c) => c.id);
      opt.store.set(key('demo'), ids); opt.store.set(key('seen'), ids); redraw();
    } else if (k === 'copy') copy();
    else if (k === 'start') {
      KusaBattle.start(root, { data, team: mine.map((n) => ({ ch: n.ch, count: n.count, look: look(n) })),
        first: mine.findIndex((n) => n.ch.id === t.dataset.id), month: opt.month || new Date().getMonth() + 1, onQuit: redraw });
    }
  }

  return { load, has, render, code };
})();
