// ============================================================
// 見本の写真（確定する前に、自分の撮った植物と見比べる）
//   iNaturalist の公開 API を学名で引く。利用許諾（CC）のある写真だけを、撮った人の表示と一緒に出す。
//   別の種を見本にしないよう、学名（別名をふくむ）がぴったり合う分類だけを使う。送るのは学名だけ。
// ============================================================
window.Samples = (function () {
  'use strict';
  const API = 'https://api.inaturalist.org/v1/taxa';
  const MAX = 4, KEY = 'samples.v1';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = (s) => String(s || '').replace(/×/g, ' ').replace(/\s+spp?\.$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const queryOf = (sci) => clean(sci).split(' ').slice(0, 2).join(' ');   // 属＋種小名（spp. は属だけ）

  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { cache = {}; }
  const pending = {};
  function save() {
    const keys = Object.keys(cache);
    keys.slice(0, Math.max(0, keys.length - 80)).forEach((k) => delete cache[k]);
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* 容量がなければ、この画面の間だけ覚える */ }
  }

  // 検索結果から、学名が合う植物を選ぶ（合うものがなければ null）
  function pick(results, q) {
    const plants = (results || []).filter((t) => t.iconic_taxon_name === 'Plantae');
    return plants.find((t) => clean(t.name) === q) || plants.find((t) => clean(t.matched_term) === q) || null;
  }
  // 分類の詳細 → 出してよい写真
  function photosOf(t) {
    const list = [t && t.default_photo].concat(((t && t.taxon_photos) || []).map((x) => x.photo));
    const seen = {};
    return list.filter((p) => p && p.license_code && p.medium_url && !seen[p.id] && (seen[p.id] = true)).slice(0, MAX)
      .map((p) => ({ s: p.square_url || p.medium_url, m: p.medium_url, a: p.attribution }));
  }
  async function getJson(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  function load(q) {
    if (cache[q]) return Promise.resolve(cache[q]);
    if (!pending[q]) pending[q] = (async () => {
      const found = pick((await getJson(API + '?is_active=true&per_page=30&q=' + encodeURIComponent(q))).results, q);
      const full = found ? (await getJson(API + '/' + found.id)).results[0] : null;
      cache[q] = { id: found ? found.id : 0, photos: photosOf(full) };
      save();
      return cache[q];
    })().finally(() => { delete pending[q]; });
    return pending[q];
  }

  function inner(q, d) {
    const more = `<a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}" target="_blank" rel="noopener">ほかの写真を調べる</a>`;
    if (!d.photos.length) return `<p class="small muted">見本の写真が見つかりません。${more}</p>`;
    return `<div class="sthumbs">${d.photos.map((p) => `<button type="button" class="sthumb" data-big="${esc(p.m)}" data-by="${esc(p.a)}"><img src="${esc(p.s)}" alt="見本" title="${esc(p.a)}" loading="lazy"></button>`).join('')}</div>
      <p class="small muted">写真：<a href="https://www.inaturalist.org/taxa/${d.id}" target="_blank" rel="noopener">iNaturalist</a>（押すと大きく。撮った人も出ます）・${more}</p>`;
  }
  // 置き場所を作る。覚えていればすぐ中身を入れる（描き直しでちらつかない）
  function html(plant) {
    const q = plant && queryOf(plant.sci);
    if (!q) return '';
    return `<div class="samples" data-q="${esc(q)}"><p class="sname">見本：<b>${esc(plant.name)}</b></p><div class="sbody">${cache[q] ? inner(q, cache[q]) : '<p class="small muted">見本の写真を読み込んでいます…</p>'}</div></div>`;
  }
  function fill(root) {
    root.querySelectorAll('.samples[data-q]').forEach((el) => {
      const q = el.dataset.q, body = el.querySelector('.sbody');
      if (cache[q]) return;
      load(q).then((d) => { body.innerHTML = inner(q, d); })
        .catch(() => { body.innerHTML = '<p class="small muted">見本の写真を読めません（電波を確かめてください）。</p>'; });
    });
  }

  // 大きく見る（どこを押しても閉じる）
  document.addEventListener('click', (e) => {
    const old = document.getElementById('sbig');
    if (old) { old.remove(); return; }
    const b = e.target.closest && e.target.closest('.sthumb');
    if (!b) return;
    const v = document.createElement('div');
    v.id = 'sbig';
    v.innerHTML = `<img src="${esc(b.dataset.big)}" alt="見本"><p>${esc(b.dataset.by)}</p><p>押すと閉じます</p>`;
    document.body.appendChild(v);
  }, true);

  return { html, fill, load, pick, queryOf, photosOf };
})();
