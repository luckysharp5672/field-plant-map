// gas/src/narrow.js の写し（tools/build_gas.py が作る。直すときは元を直す）
// ============================================================
// 候補の絞り込み（入出力を持たない処理）
//   位置 → ゾーン、月 → 季節の重み、を掛けて、AI に渡す候補を上位N件にする。
//   plants.json の habitats × zones.json の habitats × 月、から計算する（「ゾーン×植物×月」の表は持たない）。
//   0件にならないよう、季節外・生育環境外でも小さな重みを残す（端境期・GPSのずれ対策）。
// ============================================================
var Narrow = (function () {
  'use strict';

  var ADJ_W = 0.35;   // 前月・翌月の重み
  var OFF_W = 0.08;   // 季節外
  var HAB_OFF = 0.12; // 生育環境が合わない

  // "4-6" "11-2" "9" → 月の配列
  function expandRange(key) {
    var m = String(key).split('-'), a = Number(m[0]), b = m.length > 1 ? Number(m[1]) : a, out = [];
    if (!(a >= 1 && a <= 12 && b >= 1 && b <= 12)) return out;
    for (var i = a, n = 0; n < 12; n++) { out.push(i); if (i === b) break; i = i % 12 + 1; }
    return out;
  }
  // months: {"4-5":"開花"} → {4:"開花",5:"開花"}（先に書いたものを優先）
  function monthMap(months) {
    var r = {};
    Object.keys(months || {}).forEach(function (k) { expandRange(k).forEach(function (mm) { if (!r[mm]) r[mm] = months[k]; }); });
    return r;
  }
  function prevM(m) { return m === 1 ? 12 : m - 1; }
  function nextM(m) { return m === 12 ? 1 : m + 1; }
  function area(z) { return (z.bbox[2] - z.bbox[0]) * (z.bbox[3] - z.bbox[1]); }
  function inBox(z, lat, lng) { return lat >= z.bbox[0] && lat <= z.bbox[2] && lng >= z.bbox[1] && lng <= z.bbox[3]; }
  function centerDist(z, lat, lng) {
    var cy = (z.bbox[0] + z.bbox[2]) / 2, cx = (z.bbox[1] + z.bbox[3]) / 2;
    var dy = (lat - cy) * 111000, dx = (lng - cx) * 111000 * Math.cos(cy * Math.PI / 180);
    return Math.sqrt(dx * dx + dy * dy);
  }

  // 位置 → ゾーン。入っているゾーンのうち面積が最小のもの。なければ中心が最も近いもの。位置がなければ null
  function findZone(zones, lat, lng) {
    if (lat == null || lng == null || !zones.length) return null;
    var hit = zones.filter(function (z) { return inBox(z, lat, lng); }).sort(function (a, b) { return area(a) - area(b); });
    if (hit.length) return hit[0];
    return zones.slice().sort(function (a, b) { return centerDist(a, lat, lng) - centerDist(b, lat, lng); })[0];
  }

  // 月ごとの重みと、その月の姿
  function seasonOf(plant, month) {
    var mm = monthMap(plant.months);
    if (mm[month]) return { w: 1, stage: mm[month] };
    if (mm[prevM(month)]) return { w: ADJ_W, stage: mm[prevM(month)] };
    if (mm[nextM(month)]) return { w: ADJ_W, stage: mm[nextM(month)] };
    return { w: OFF_W, stage: '' };
  }
  function habitatOf(plant, zone) {
    var best = 0;
    (plant.habitats || []).forEach(function (h) { best = Math.max(best, Number((zone.habitats || {})[h]) || 0); });
    return best > 0 ? best : HAB_OFF;
  }

  // recent: {plant_id: 件数}（同じゾーン・同じ月に確定された数）。位置がないときは最後（広域）のゾーンで見る
  function candidates(data, lat, lng, month, recent, limit) {
    var zone = findZone(data.zones, lat, lng) || data.zones[data.zones.length - 1];
    var rows = data.plants.map(function (p) {
      var s = seasonOf(p, month);
      var score = (Number(p.base) || 1) * habitatOf(p, zone) * s.w + Math.min(1, ((recent && recent[p.id]) || 0) * 0.2);
      return { id: p.id, name: p.name, stage: s.stage, hint: p.hint, score: Math.round(score * 1000) / 1000 };
    });
    rows.sort(function (a, b) { return b.score - a.score || (a.id < b.id ? -1 : 1); });
    return { zone: { id: zone.id, name: zone.name }, month: month, list: rows.slice(0, limit || 25) };
  }

  return { expandRange: expandRange, monthMap: monthMap, findZone: findZone, seasonOf: seasonOf, candidates: candidates };
})();
if (typeof module !== 'undefined') module.exports = Narrow;
