// ============================================================
// ブラウザの簡単なバトルの決まり（画面を持たない。node でも動く）
//   技・能力値は data/characters.json。育成はしない（育てるのはゲームアプリ側）
// ============================================================
(function (root) {
  const HOME_BONUS = 1.25, SEASON_BONUS = 1.15, QUIZ_BONUS = 1.3;

  function fighter(ch, friendship) {
    const up = Math.min(5, Math.max(0, (friendship || 1) - 1)); // 同じ植物を撮った回数で少し強くなる
    const max = ch.hp + up * 3;
    return { ch, hp: max, max, atk: ch.atk + up, def: ch.def, spd: ch.spd,
      used: {}, rage: 0, guard: 0, thorns: 0, weak: 0, slow: 0, exposed: false };
  }

  const atHome = (f, stage) => f.ch.habitats.indexOf(stage) >= 0;
  const inBloom = (f, month) => f.ch.flower.indexOf(month) >= 0;
  const left = (f, i) => { const m = f.ch.moves[i]; return m.uses ? m.uses - (f.used[i] || 0) : null; };
  const usable = (f, i) => left(f, i) !== 0;

  function damage(a, d, move, env, rng) {
    let v = move.power * (a.atk + a.rage) / (d.def + d.guard);
    if (atHome(a, env.stage)) v *= HOME_BONUS;
    if (inBloom(a, env.month)) v *= SEASON_BONUS;
    if (a.weak > 0) v *= 0.7;
    if (d.exposed) v *= QUIZ_BONUS;
    return Math.max(1, Math.round(v * (0.9 + rng() * 0.2)));
  }

  // 1つの技を使う。起きたことを順に返す（a, d はその時点の残りHP）
  function act(a, d, i, env, rng) {
    const m = a.ch.moves[i], ev = [];
    const push = (text, extra) => ev.push(Object.assign({ text, a: a.hp, d: d.hp }, extra || {}));
    if (m.uses) a.used[i] = (a.used[i] || 0) + 1;
    push(`${a.ch.name}の「${m.name}」！`);
    if (m.kind === 'stomp') { a.guard = Math.min(9, a.guard + 3); a.stomp = true; push(m.text); }
    else if (m.kind === 'heal') { a.hp = Math.min(a.max, a.hp + Math.round(a.max * 0.35)); push(m.text); }
    else if (m.kind === 'thorns') { a.thorns = 3; push(m.text); }
    else if (m.kind === 'season') {
      if (inBloom(a, env.month)) { a.rage = Math.min(9, a.rage + 4); push(`${m.text} 花のすがたで こうげきが上がった！`); }
      else { a.guard = Math.min(9, a.guard + 4); push(`${m.text} 葉のすがたで まもりが上がった！`); }
    } else {
      if (rng() * 100 >= m.acc) { push('しかし はずれた！'); return ev; }
      const v = damage(a, d, m, env, rng);
      d.hp = Math.max(0, d.hp - v);
      push(m.text, { hit: 'd' });
      if (atHome(a, env.stage)) push('すみかの力で いきおいがついた！');
      if (d.stomp && d.hp > 0) { d.rage = Math.min(9, d.rage + 2); push(`${d.ch.name}は 打たれて力がわいた！`); }
      if (d.thorns > 0) { a.hp = Math.max(0, a.hp - 6); push(`どくの守り！ ${a.ch.name}も きずついた`, { hit: 'a' }); }
      if (d.hp > 0) {
        if (m.effect === 'weaken') { d.weak = 3; push(`${d.ch.name}の こうげきが下がった！`); }
        if (m.effect === 'slow') { d.slow = 3; push(`${d.ch.name}の 動きがにぶった！`); }
      }
      if (m.effect === 'drain' && a.hp > 0) { a.hp = Math.min(a.max, a.hp + Math.ceil(v / 2)); push(`${a.ch.name}は 元気を吸いとった！`); }
    }
    return ev;
  }

  const speed = (f) => f.spd * (f.slow > 0 ? 0.6 : 1);
  function order(p, e, rng) { const a = speed(p), b = speed(e); return a > b || (a === b && rng() < 0.5) ? ['p', 'e'] : ['e', 'p']; }
  function endTurn(list) { list.forEach((f) => { ['weak', 'slow', 'thorns'].forEach((k) => { if (f[k] > 0) f[k]--; }); }); }

  // 相手の考え：減っていれば回復、ときどき補助、ふだんは期待ダメージの大きい技
  function choose(e, p, env, rng) {
    const ids = e.ch.moves.map((_, i) => i).filter((i) => usable(e, i));
    const heal = ids.find((i) => e.ch.moves[i].kind === 'heal');
    if (heal != null && e.hp < e.max * 0.4) return heal;
    const attacks = ids.filter((i) => e.ch.moves[i].power), others = ids.filter((i) => !e.ch.moves[i].power && e.ch.moves[i].kind !== 'heal');
    if (others.length && rng() < 0.2) return others[Math.floor(rng() * others.length)];
    if (rng() < 0.4) return attacks[Math.floor(rng() * attacks.length)];
    const score = (i) => e.ch.moves[i].power * e.ch.moves[i].acc;
    return attacks.sort((a, b) => score(b) - score(a))[0];
  }

  const R = { atHome, inBloom, HOME_BONUS, SEASON_BONUS, fighter, act, order, endTurn, choose, usable, left };
  if (typeof module !== 'undefined') module.exports = R; else root.KusaRules = R;
})(typeof window !== 'undefined' ? window : this);
