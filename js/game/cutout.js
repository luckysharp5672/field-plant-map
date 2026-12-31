// ============================================================
// AI が作った絵（白い背景に、左が正面・右が後ろ姿）を、背景を透明にした2枚に分ける
//   Cutout.split(dataURL) → Promise<{front, back}>（どちらも dataURL）
// ============================================================
window.Cutout = (function () {
  // 画像の端とつながる白っぽい所を透明にする（線で囲まれた白い体は残る）
  function clearBackground(px, w, h) {
    const light = (i) => { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; const lo = Math.min(r, g, b); return lo >= 225 && Math.max(r, g, b) - lo <= 28; };
    const seen = new Uint8Array(w * h), stack = [];
    const visit = (i) => { if (!seen[i] && light(i)) { seen[i] = 1; stack.push(i); } };
    for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      px[i * 4 + 3] = 0;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < w * (h - 1)) visit(i + w);
    }
  }

  // x0〜x1 の列で、透明でない所を囲む枠を切り出す
  function crop(canvas, px, x0, x1) {
    const w = canvas.width, h = canvas.height;
    let l = x1, r = x0, t = h, b = 0;
    for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) if (px[(y * w + x) * 4 + 3]) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
    if (r <= l || b <= t) { l = x0; r = x1 - 1; t = 0; b = h - 1; }
    const out = document.createElement('canvas');
    out.width = r - l + 1; out.height = b - t + 1;
    out.getContext('2d').drawImage(canvas, l, t, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  function split(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const s = Math.min(1, 768 / img.naturalWidth), w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, w, h);
        const data = g.getImageData(0, 0, w, h), px = data.data;
        clearBackground(px, w, h);
        g.putImageData(data, 0, 0);
        // 2体の間：中央に近い、何もない列で分ける
        const empty = (x) => { for (let y = 0; y < h; y += 2) if (px[(y * w + x) * 4 + 3]) return false; return true; };
        let cut = w >> 1;
        for (let d = 0; d < w / 4; d++) {
          if (empty((w >> 1) - d)) { cut = (w >> 1) - d; break; }
          if (empty((w >> 1) + d)) { cut = (w >> 1) + d; break; }
        }
        resolve({ front: crop(cv, px, 0, cut), back: crop(cv, px, cut, w) });
      };
      img.src = src;
    });
  }

  return { split };
})();
