// ============================================================
// ブラウザの簡単なバトルの画面。決まりは rules.js
//   KusaBattle.start(el, { data, team:[{ch, count, look}], first, month, onQuit })
// ============================================================
window.KusaBattle = (function () {
  const R = window.KusaRules, esc = U.esc;
  let B = null, root = null;

  const img = (ch, side, style) => `<img class="kspr" src="${ch.img}_${side}.webp" alt="${esc(ch.name)}" style="${style || ''}">`;
  const me = () => B.team[B.cur];

  function start(el, o) {
    root = el;
    const mineId = o.team[o.first].ch.id;
    const others = o.data.characters.filter((c) => c.id !== mineId);
    const foe = others[Math.floor(Math.random() * others.length)];
    const stages = Object.keys(o.data.stages); // 舞台はどこでも。すみかが合う側が有利になる
    B = { o, team: o.team.map((n) => ({ n, f: R.fighter(n.ch, n.count) })), cur: o.first, foe: R.fighter(foe, 1),
      env: { stage: stages[Math.floor(Math.random() * stages.length)], month: o.month },
      msg: `野生の ${foe.name}が あらわれた！`, queue: [], told: {}, menu: 'main', busy: false, asked: false, over: false, force: false };
    B.hp = { p: me().f.hp, e: B.foe.hp };
    draw();
    window.scrollTo(0, 0);
  }
  function stop() { B = null; }

  // 体力は水滴10粒。1粒でも残っていれば、まだ戦える
  function drops(hp, max) {
    const n = Math.ceil(hp / max * 10);
    return `<div class="kdrops${n <= 2 ? ' low' : ''}" aria-hidden="true">${'<i class="on"></i>'.repeat(n)}${'<i></i>'.repeat(10 - n)}</div>`;
  }

  // 場所と季節の丸い札。得をするなかまがいると光り、押すと理由が出る
  const icon = (body) => `<svg viewBox="0 0 40 40" aria-hidden="true">${body}</svg>`;
  const PLACE = {
    town: icon('<path d="M14 36 18 6h4l4 30Z" fill="#c9a86a"/><path d="M20 10v5m0 6v5m0 5v3" stroke="#fff" stroke-width="2"/><path d="M5 22l6-6 6 6v8H5Z" fill="#b5533c"/>'),
    stream: icon('<path d="M24 4C10 12 34 20 18 26S14 34 16 38" fill="none" stroke="#3f9fc4" stroke-width="7" stroke-linecap="round"/><path d="M5 14q4-3 8 0M27 30q4-3 8 0" fill="none" stroke="#3f9fc4" stroke-width="2"/>'),
    grass: icon('<path d="M4 32h32" stroke="#8a6b3d" stroke-width="3"/><path d="M11 31V18m0 6-5-6m5 6 5-6M29 31V18m0 6-5-6m5 6 5-6M20 31V11m0 9-6-7m6 7 6-7" fill="none" stroke="#4f8f2c" stroke-width="2.5" stroke-linecap="round"/>'),
    forest: icon('<path d="M13 6 4 24h18ZM27 10l-9 18h18Z" fill="#2f6b43"/><path d="M13 24v10M27 28v7" stroke="#6b4a2b" stroke-width="3"/>')
  };
  const SEASON = {
    spring: icon('<g fill="#ee9ab4"><circle cx="20" cy="11" r="7"/><circle cx="29" cy="18" r="7"/><circle cx="25" cy="28" r="7"/><circle cx="15" cy="28" r="7"/><circle cx="11" cy="18" r="7"/></g><circle cx="20" cy="20" r="4" fill="#f7d354"/>'),
    summer: icon('<circle cx="20" cy="20" r="9" fill="#f2a62b"/><path d="M20 3v6m0 22v6M3 20h6m22 0h6M8 8l4 4m16 16 4 4M32 8l-4 4M12 28l-4 4" stroke="#f2a62b" stroke-width="3" stroke-linecap="round"/>'),
    autumn: icon('<path d="M20 3l3 9 6-3-2 9 9 1-7 6 3 5-10-2-2 4-2-4-10 2 3-5-7-6 9-1-2-9 6 3Z" fill="#d4572a"/><path d="M20 28v10" stroke="#8a3a1c" stroke-width="2.5"/>'),
    winter: icon('<path d="M20 4v32M6 12l28 16M34 12 6 28M16 7l4 4 4-4M16 33l4-4 4 4" fill="none" stroke="#4d8fb5" stroke-width="2.5" stroke-linecap="round"/>')
  };
  const seasonOf = (m) => m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
  const lucky = (k, f) => k === 'place' ? R.atHome(f, B.env.stage) : R.inBloom(f, B.env.month);

  function badges(stage) {
    const one = (k, art, label) => {
      const on = B.team.some((t) => t.f.hp > 0 && lucky(k, t.f));
      return `<button class="kbadge${on ? ' on' : ''}" data-b="info" data-k="${k}" aria-expanded="${B.info === k}" aria-label="${esc(label)}${on ? '（得をするなかまがいる）' : ''}"><span>${art}</span><small>${esc(label)}</small></button>`;
    };
    return `<div class="kbadges">${one('place', PLACE[B.env.stage] || '', stage.name)}${one('season', SEASON[seasonOf(B.env.month)], B.env.month + '月')}</div>`;
  }

  function infoHtml(stage) {
    if (!B.info) return '';
    const place = B.info === 'place';
    const names = B.team.filter((t) => t.f.hp > 0 && lucky(B.info, t.f)).map((t) => t.f.ch.name);
    const head = place ? `ここは「${stage.name}」` : `いまは${B.env.month}月`;
    const rule = place ? `すみかが合う子は、こうげきが${R.HOME_BONUS}倍。` : `花の時期の子は、こうげきが${R.SEASON_BONUS}倍。`;
    const mine = names.length ? `なかま：${names.join('、')}` : `なかまに、${place ? 'ここにすむ子' : 'いま花の時期の子'}はいません。`;
    const foe = lucky(B.info, B.foe) ? `相手の ${B.foe.ch.name}も得をします。` : '';
    return `<button class="kinfo" data-b="info" data-k="${B.info}"><b>${esc(head)}</b><br>${esc(rule)}<br>${esc(mine)}${foe ? '<br>' + esc(foe) : ''}<small>タップで とじる</small></button>`;
  }

  function hpBox(f, hp, side) {
    return `<div class="khp ${side}"><b>${side === 'foe' ? '<small>野生の</small> ' : ''}${esc(f.ch.name)}</b>${drops(hp, f.max)}
      <small>HP ${hp}/${f.max}${f.weak ? ' ・こうげき↓' : ''}${f.slow ? ' ・すばやさ↓' : ''}${f.thorns ? ' ・どくの守り' : ''}${f.exposed ? ' ・みやぶられた' : ''}</small></div>`;
  }

  function menuHtml() {
    const f = me().f;
    if (B.over) return '<button class="btn block" data-b="quit">もどる</button>';
    if (B.busy) return '<button class="btn block" data-b="next">▶ つぎへ</button>';
    const back = '<button class="link" data-b="menu" data-m="main">もどる</button>';
    if (B.menu === 'moves') return `<div class="kgrid">${f.ch.moves.map((m, i) => `<button class="kleaf" data-b="move" data-i="${i}" ${R.usable(f, i) ? '' : 'disabled'}>${esc(m.name)}${m.uses ? `<small>あと${R.left(f, i)}回</small>` : ''}</button>`).join('')}</div>${back}`;
    if (B.menu === 'team') return `<div class="kgrid">${B.team.map((t, i) => `<button class="btn ghost" data-b="swap" data-i="${i}" ${i === B.cur || t.f.hp <= 0 ? 'disabled' : ''}>${esc(t.f.ch.name)}<small>HP ${t.f.hp}/${t.f.max}</small></button>`).join('')}</div>${B.force ? '' : back}`;
    if (B.menu === 'quiz') { const q = B.foe.ch.quiz; return `<p><b>${esc(q.q)}</b></p>${q.options.map((o, i) => `<button class="btn ghost block" data-b="answer" data-i="${i}">${esc(o)}</button>`).join('')}${back}`; }
    return `<div class="kgrid"><button class="btn" data-b="menu" data-m="moves">たたかう</button><button class="btn ghost" data-b="menu" data-m="quiz" ${B.asked ? 'disabled' : ''}>しらべる</button>
      <button class="btn ghost" data-b="menu" data-m="team" ${B.team.length < 2 ? 'disabled' : ''}>こうたい</button><button class="btn ghost" data-b="quit">にげる</button></div>`;
  }

  function draw() {
    const s = B.o.data.stages[B.env.stage], p = me();
    root._html = '';
    root.innerHTML = `<div id="kbattle">
      <div class="kfield" style="--sky:${s.sky};--ground:${s.ground}">
        ${badges(s)}${infoHtml(s)}
        ${hpBox(B.foe, B.hp.e, 'foe')}
        <div class="kpos foe ${B.shake === 'e' ? 'shake' : ''}">${B.hp.e > 0 ? img(B.foe.ch, 'front') : ''}</div>
        <div class="kpos me ${B.shake === 'p' ? 'shake' : ''}">${B.hp.p > 0 ? img(p.f.ch, 'back', p.n.look) : ''}</div>
        ${hpBox(p.f, B.hp.p, 'me')}
      </div>
      <div class="kmsg" aria-live="polite">${esc(B.msg)}</div>
      <div class="kmenu">${menuHtml()}</div></div>`;
  }

  // 出来事を1つずつ読み上げる
  function next() {
    const ev = B.queue.shift();
    B.shake = null;
    if (!ev) { B.busy = false; after(); draw(); return; }
    B.msg = ev.text;
    if (ev.who) {
      const other = ev.who === 'p' ? 'e' : 'p';
      B.hp[ev.who] = ev.a; B.hp[other] = ev.d;
      if (ev.hit) B.shake = ev.hit === 'a' ? ev.who : other;
    }
    draw();
  }
  function play(q) { B.queue = q; B.busy = true; B.menu = 'main'; next(); }

  function after() {
    if (B.foe.hp <= 0 || B.team.every((t) => t.f.hp <= 0)) {
      const win = B.foe.hp <= 0, c = B.foe.ch;
      B.over = true;
      B.msg = `${win ? '勝った！' : '負けてしまった…'} ${c.quiz.learn}`;
    } else if (me().f.hp <= 0) { B.force = true; B.menu = 'team'; B.msg = 'つぎは だれで いく？'; }
    else { B.menu = 'main'; B.msg = `${me().f.ch.name}は どうする？`; }
  }

  // 1ターン。moveIndex が null なら相手だけが動く（こうたい・しらべる のあと）。first は先に読む出来事
  function turn(moveIndex, first) {
    const q = first || [], p = me().f, e = B.foe;
    const seq = moveIndex == null ? ['e'] : R.order(p, e, Math.random);
    const foeMove = R.choose(e, p, B.env, Math.random);
    seq.forEach((who) => {
      if (p.hp <= 0 || e.hp <= 0) return;
      const list = who === 'p' ? R.act(p, e, moveIndex, B.env, Math.random) : R.act(e, p, foeMove, B.env, Math.random);
      list.forEach((ev) => q.push(Object.assign(ev, { who })));
      if (who === 'p') { const m = p.ch.moves[moveIndex]; if (m.learn && !B.told[m.name]) { B.told[m.name] = true; q.push({ text: `📖 ${m.learn}` }); } }
    });
    if (p.hp <= 0) q.push({ text: `${p.ch.name}は しおれてしまった` });
    if (e.hp <= 0) q.push({ text: `野生の ${e.ch.name}は しおれてしまった` });
    R.endTurn([p, e]);
    play(q);
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-b]'); if (!t || t.disabled || !B) return;
    const k = t.dataset.b, i = Number(t.dataset.i);
    if (k === 'info') { B.info = B.info === t.dataset.k ? null : t.dataset.k; draw(); return; }
    B.info = null;
    if (k === 'quit') { const done = B.o.onQuit; stop(); done(); }
    else if (k === 'next') next();
    else if (k === 'menu') { B.menu = t.dataset.m; draw(); }
    else if (k === 'move') turn(i);
    else if (k === 'swap') {
      B.cur = i; B.hp.p = me().f.hp;
      const call = `いけっ、${me().f.ch.name}！`;
      if (B.force) { B.force = false; B.menu = 'main'; B.msg = call; draw(); } else turn(null, [{ text: call }]);
    } else if (k === 'answer') {
      const q = B.foe.ch.quiz, ok = i === q.answer;
      B.asked = true; if (ok) B.foe.exposed = true;
      turn(null, [{ text: ok ? `せいかい！ ${B.foe.ch.name}の弱点を みやぶった！` : 'ざんねん、ちがった！' }, { text: `📖 ${q.learn}` }]);
    }
  });

  return { start, stop, draw, get active() { return !!B; } };
})();
