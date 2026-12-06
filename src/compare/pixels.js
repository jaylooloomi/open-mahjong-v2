// @ts-check
/**
 * 比對工具的像素處理（純函式，不碰 DOM；瀏覽器與 Node 共用）。
 * 影像一律是 1150×720 的 RGBA（ImageData 或同樣形狀的物件）。
 */

/**
 * @typedef {Object} RGBAImage
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray|Uint8Array} data  RGBA，每個像素 4 個位元組
 */

/** @typedef {{x0: number, y0: number, x1: number, y1: number}} Box  右、下邊不含 */

/**
 * @typedef {Object} Blob
 * @property {number} x0 @property {number} y0 @property {number} x1 @property {number} y1  外框（右、下邊不含）
 * @property {number} area   像素數
 * @property {number} cx @property {number} cy  重心
 */

/** @param {number} r @param {number} g @param {number} b */
export const lumaOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** @param {number} r @param {number} g @param {number} b */
export const chromaOf = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);

/**
 * 色相（0–360 度；灰色回傳 -1）。
 * @param {number} r @param {number} g @param {number} b
 */
export function hueOf(r, g, b) {
  const max = Math.max(r, g, b);
  const c = max - Math.min(r, g, b);
  if (c === 0) return -1;
  let h;
  if (max === r) h = ((g - b) / c) % 6;
  else if (max === g) h = (b - r) / c + 2;
  else h = (r - g) / c + 4;
  return (h * 60 + 360) % 360;
}

/** 兩個色相差幾度（0–180） @param {number} a @param {number} b */
export const hueDistance = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * 把框限制在影像內並取整。
 * @param {RGBAImage} img @param {Box} box @returns {Box}
 */
export function clampBox(img, box) {
  return {
    x0: Math.max(0, Math.min(img.width, Math.floor(box.x0))),
    y0: Math.max(0, Math.min(img.height, Math.floor(box.y0))),
    x1: Math.max(0, Math.min(img.width, Math.ceil(box.x1))),
    y1: Math.max(0, Math.min(img.height, Math.ceil(box.y1))),
  };
}

/**
 * 框內符合條件的像素標成 1。
 * @param {RGBAImage} img @param {Box} box
 * @param {(r: number, g: number, b: number) => boolean} test
 * @returns {{mask: Uint8Array, box: Box, w: number, h: number}}
 */
export function maskOf(img, box, test) {
  const b = clampBox(img, box);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  const mask = new Uint8Array(Math.max(0, w * h));
  const d = img.data;
  for (let y = 0; y < h; y++) {
    let i = ((b.y0 + y) * img.width + b.x0) * 4;
    for (let x = 0; x < w; x++, i += 4) if (test(d[i], d[i + 1], d[i + 2])) mask[y * w + x] = 1;
  }
  return { mask, box: b, w, h };
}

/**
 * 框內符合條件的像素比例（0–1）。
 * @param {RGBAImage} img @param {Box} box @param {(r: number, g: number, b: number) => boolean} test
 */
export function fractionOf(img, box, test) {
  const { mask } = maskOf(img, box, test);
  if (mask.length === 0) return 0;
  let n = 0;
  for (const v of mask) n += v;
  return n / mask.length;
}

/**
 * 框內符合條件的像素的平均亮度與數量。
 * @param {RGBAImage} img @param {Box} box @param {(r: number, g: number, b: number) => boolean} test
 */
export function lumaWhere(img, box, test) {
  const b = clampBox(img, box);
  const d = img.data;
  let n = 0;
  let sum = 0;
  for (let y = b.y0; y < b.y1; y++) {
    for (let x = b.x0, i = (y * img.width + b.x0) * 4; x < b.x1; x++, i += 4) {
      if (!test(d[i], d[i + 1], d[i + 2])) continue;
      n++;
      sum += lumaOf(d[i], d[i + 1], d[i + 2]);
    }
  }
  return { count: n, mean: n ? sum / n : 0 };
}

/**
 * 四連通的連通區塊（座標換回整張影像）。
 * @param {{mask: Uint8Array, box: Box, w: number, h: number}} m
 * @param {number} [minArea]
 * @returns {Blob[]}
 */
export function blobsOf({ mask, box, w, h }, minArea = 1) {
  const seen = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
  /** @type {Blob[]} */
  const out = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let area = 0;
    let sx = 0;
    let sy = 0;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    while (top > 0) {
      const p = stack[--top];
      const x = p % w;
      const y = (p - x) / w;
      area++;
      sx += x;
      sy += y;
      if (x < x0) x0 = x;
      if (x >= x1) x1 = x + 1;
      if (y < y0) y0 = y;
      if (y >= y1) y1 = y + 1;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[top++] = p - w; }
      if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[top++] = p + w; }
    }
    if (area < minArea) continue;
    out.push({
      x0: x0 + box.x0, y0: y0 + box.y0, x1: x1 + box.x0, y1: y1 + box.y0,
      area, cx: sx / area + box.x0, cy: sy / area + box.y0,
    });
  }
  return out;
}

/** 兩個框的交集面積比（IoU） @param {Box} a @param {Box} b */
export function iouOf(a, b) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - inter);
}

/**
 * 把框內的遮罩縮成 cols × rows 格，每格是符合條件的比例（0–1）；比對文字、數字、牌面圖案用。
 * @param {RGBAImage} img @param {Box} box @param {(r: number, g: number, b: number) => boolean} test
 * @param {number} cols @param {number} rows
 */
export function gridOf(img, box, test, cols, rows) {
  const { mask, w, h } = maskOf(img, box, test);
  const out = new Float32Array(cols * rows);
  if (w === 0 || h === 0) return out;
  const counts = new Float32Array(cols * rows);
  for (let y = 0; y < h; y++) {
    const gy = Math.min(rows - 1, Math.floor((y * rows) / h));
    for (let x = 0; x < w; x++) {
      const k = gy * cols + Math.min(cols - 1, Math.floor((x * cols) / w));
      out[k] += mask[y * w + x];
      counts[k]++;
    }
  }
  for (let k = 0; k < out.length; k++) out[k] = counts[k] ? out[k] / counts[k] : 0;
  return out;
}

/**
 * 整張影像的亮度（Float32Array，每個像素一個值），先做 (2r+1)×(2r+1) 平均
 * （影片有壓縮與模糊，兩邊都抹一下比較公平；抹得越多越只看大致的形狀）。
 * @param {RGBAImage} img @param {{blur?: number}} [options]  blur = 半徑 r（0 = 不抹）
 * @returns {{width: number, height: number, lum: Float32Array}}
 */
export function lumaImage(img, { blur = 1 } = {}) {
  const { width: W, height: H, data: d } = img;
  const lum = new Float32Array(W * H);
  for (let p = 0, i = 0; p < lum.length; p++, i += 4) lum[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return { width: W, height: H, lum: blur > 0 ? boxBlur(lum, W, H, blur) : lum };
}

/**
 * 盒狀平均（先橫後直，邊界用最近的像素）。
 * @param {Float32Array} src @param {number} W @param {number} H @param {number} r
 */
export function boxBlur(src, W, H, r) {
  const tmp = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  const n = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[row + Math.min(W - 1, Math.max(0, k))];
    for (let x = 0; x < W; x++) {
      tmp[row + x] = sum / n;
      sum += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += tmp[Math.min(H - 1, Math.max(0, k)) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = sum / n;
      sum += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

/**
 * 在 b 上把框移動 dx∈[-sx, sx]、dy∈[dyMin, dyMax]，找出跟 a 同一個框最像的位置（正規化相關係數）。
 * 兩塊都幾乎是平的（例如一片空白）時，用平均亮度差判斷，相關係數回傳 1 或 0。
 * @param {{width: number, height: number, lum: Float32Array}} a
 * @param {{width: number, height: number, lum: Float32Array}} b
 * @param {Box} box
 * @param {{sx?: number, dyMin?: number, dyMax?: number, step?: number}} [range]
 * @returns {{ncc: number, dx: number, dy: number}}
 */
export function bestShift(a, b, box, { sx = 6, dyMin = -6, dyMax = 6, step = 1 } = {}) {
  const W = a.width;
  const x0 = Math.max(0, Math.floor(box.x0));
  const y0 = Math.max(0, Math.floor(box.y0));
  const x1 = Math.min(W, Math.ceil(box.x1));
  const y1 = Math.min(a.height, Math.ceil(box.y1));
  const n = Math.max(0, (x1 - x0) * (y1 - y0));
  if (n === 0) return { ncc: 0, dx: 0, dy: 0 };
  let sa = 0;
  let saa = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0, p = y * W + x0; x < x1; x++, p++) {
      sa += a.lum[p];
      saa += a.lum[p] * a.lum[p];
    }
  }
  const ma = sa / n;
  const va = saa / n - ma * ma;
  let best = { ncc: -2, dx: 0, dy: 0 };
  for (let dy = dyMin; dy <= dyMax; dy += step) {
    for (let dx = -sx; dx <= sx; dx += step) {
      if (y0 + dy < 0 || y1 + dy > b.height || x0 + dx < 0 || x1 + dx > W) continue;
      let sb = 0;
      let sbb = 0;
      let sab = 0;
      for (let y = y0; y < y1; y++) {
        let p = y * W + x0;
        let q = (y + dy) * W + x0 + dx;
        for (let x = x0; x < x1; x++, p++, q++) {
          const vb = b.lum[q];
          sb += vb;
          sbb += vb * vb;
          sab += a.lum[p] * vb;
        }
      }
      const mb = sb / n;
      const vb = sbb / n - mb * mb;
      let ncc;
      if (va < 4 || vb < 4) ncc = va < 4 && vb < 4 && Math.abs(ma - mb) < 25 ? 1 : 0;
      else ncc = (sab / n - ma * mb) / Math.sqrt(va * vb);
      if (ncc > best.ncc + 1e-6 || (Math.abs(ncc - best.ncc) <= 1e-6 && Math.abs(dx) + Math.abs(dy) < Math.abs(best.dx) + Math.abs(best.dy))) {
        best = { ncc, dx, dy };
      }
    }
  }
  return best;
}

/**
 * 兩組數列的相關係數（-1..1）；兩邊都是常數時：一樣回傳 1、不一樣回傳 0。
 * @param {ArrayLike<number>} a @param {ArrayLike<number>} b
 */
export function correlationOf(a, b) {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 1;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    sab += da * db;
    saa += da * da;
    sbb += db * db;
  }
  if (saa < 1e-9 && sbb < 1e-9) return Math.abs(ma - mb) < 0.05 ? 1 : 0;
  if (saa < 1e-9 || sbb < 1e-9) return 0;
  return sab / Math.sqrt(saa * sbb);
}
