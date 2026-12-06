// @ts-check
/**
 * 以程式繪製牌面：牌身、立體邊、牌背與各牌種圖案。只在瀏覽器（canvas）使用。
 *
 * 牌面照傳統台灣麻將的樣式自己畫，配色與位置量自參考影片：
 *   - 白色牌面，立牌上緣有一條淺灰斜面；平放的牌下緣先是淺灰的前緣、再來才是牌背色。
 *   - 萬子：黑色數目字加紅色萬。字牌與花牌用粗毛筆字（楷書再描粗）。
 *   - 筒子：實心圓，四個象限各一片圓角白花瓣（綠、紅、黑）；一筒是綠色大圓、十二片尖拱形花瓣、紅色花心。
 *   - 條子：一串白心粗圈的竹節，每串約三節（綠、黑；五條、七條、九條有紅）；一條是停在綠枝上的紅鳥。
 *   - 白板：黑色粗框上有白色膠囊花紋，中間白色。
 * 牌背維持本沙盒的藍色。牌面圖案依實際像素大小快取成小點陣圖，縮放或 DPR 改變時清空。
 */
import { NAMES } from '../core/tiles.js';
import { THEME, font } from './theme.js';

const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
/** 牌面圖案點陣圖四周留白的比例 */
const FACE_PAD = 0.06;
const INK = THEME.ink;
/** 牌面圖案的白（筒子的花瓣、條子的圈心） */
const PAPER = '#ffffff';
/** K 黑、R 紅、G 綠 */
const COLORS = Object.freeze({ K: INK.black, R: INK.red, G: INK.green });

/**
 * 筒子：[u, v, 顏色, 半徑]。u、v 是圖案框內的相對位置，半徑相對於圖案的基準寬度
 * （baseSize：寬與 0.8 倍高的幾何平均）。量自參考影片的手牌（65×113 的立牌）：每一顆抓成連通區塊再換算。
 * 影片裡的筒子很大，八筒、七筒的綠色那排幾乎相接。
 * @type {Readonly<Record<number, ReadonlyArray<[number, number, 'K'|'R'|'G', number]>>>}
 */
const DOTS = Object.freeze({
  2: [[0.5, 0.25, 'G', 0.29], [0.5, 0.757, 'K', 0.29]],
  3: [[0.255, 0.187, 'G', 0.205], [0.5, 0.507, 'R', 0.205], [0.745, 0.83, 'K', 0.205]],
  4: [[0.27, 0.24, 'K', 0.215], [0.73, 0.24, 'G', 0.215], [0.27, 0.76, 'G', 0.215], [0.73, 0.76, 'K', 0.215]],
  5: [[0.245, 0.19, 'K', 0.185], [0.755, 0.19, 'G', 0.185], [0.5, 0.5, 'R', 0.185], [0.245, 0.81, 'G', 0.185], [0.755, 0.81, 'K', 0.185]],
  6: [[0.27, 0.17, 'G', 0.193], [0.73, 0.17, 'G', 0.193], [0.27, 0.51, 'R', 0.193], [0.73, 0.51, 'R', 0.193], [0.27, 0.848, 'R', 0.193], [0.73, 0.848, 'R', 0.193]],
  7: [[0.21, 0.153, 'G', 0.16], [0.5, 0.235, 'G', 0.16], [0.79, 0.317, 'G', 0.16], [0.308, 0.576, 'R', 0.16], [0.692, 0.576, 'R', 0.16], [0.308, 0.878, 'R', 0.16], [0.692, 0.878, 'R', 0.16]],
  8: [0.117, 0.372, 0.627, 0.882].flatMap((v) => /** @type {Array<[number, number, 'K', number]>} */ ([[0.316, v, 'K', 0.158], [0.684, v, 'K', 0.158]])),
  // 九筒量自牌河：三排三列排滿，幾乎相接
  9: [[0.202, 'G'], [0.5, 'R'], [0.798, 'K']].flatMap(([v, k]) => [0.161, 0.5, 0.839].map((u) => /** @type {[number, number, 'K'|'R'|'G', number]} */ ([u, /** @type {number} */ (v), /** @type {'K'|'R'|'G'} */ (k), 0.169]))),
});

/** @typedef {[number, number, number, number, 'K'|'R'|'G']} StickSpec 一串竹節 [u0, v0, u1, v1, 顏色]，兩端是整串的外緣 */
const COLS3 = [0.21, 0.5, 0.79];
/** 上下兩排竹節的範圍（影片的竹節稍微超出圖案框） */
const TOP = [-0.02, 0.468];
const BOTTOM = [0.54, 1.035];
/** @param {number[]} span @param {Array<'K'|'R'|'G'>} colors @param {number[]} [cols] @returns {StickSpec[]} */
const row3 = ([v0, v1], colors, cols = COLS3) => cols.map((u, i) => /** @type {StickSpec} */ ([u, v0, u, v1, colors[i]]));
/** @param {number} u @param {number[]} span @param {'K'|'R'|'G'} k @returns {StickSpec} */
const stick = (u, [v0, v1], k) => [u, v0, u, v1, k];
/** 條子的竹節位置與配色（量自參考影片：四條、五條、六條） @type {Readonly<Record<number, ReadonlyArray<StickSpec>>>} */
const STICKS = Object.freeze({
  2: [stick(0.5, TOP, 'G'), stick(0.5, BOTTOM, 'K')],
  3: [stick(0.5, TOP, 'K'), stick(0.27, BOTTOM, 'G'), stick(0.73, BOTTOM, 'G')],
  4: [stick(0.24, TOP, 'K'), stick(0.76, TOP, 'G'), stick(0.24, BOTTOM, 'G'), stick(0.76, BOTTOM, 'K')],
  5: [stick(0.205, TOP, 'K'), stick(0.795, TOP, 'G'), stick(0.5, [0.26, 0.76], 'R'), stick(0.205, BOTTOM, 'G'), stick(0.795, BOTTOM, 'K')],
  6: [...row3(TOP, ['K', 'K', 'K']), ...row3(BOTTOM, ['G', 'G', 'G'])],
  7: [stick(0.5, [-0.02, 0.31], 'R'), ...row3([0.35, 0.68], ['G', 'K', 'G']), ...row3([0.71, 1.035], ['G', 'K', 'G'])],
  8: [
    [0.14, -0.01, 0.3, 0.44, 'G'], [0.33, 0.44, 0.47, 0.1, 'G'], [0.53, 0.1, 0.67, 0.44, 'G'], [0.7, 0.44, 0.86, -0.01, 'G'],
    [0.14, 1.025, 0.3, 0.57, 'K'], [0.33, 0.57, 0.47, 0.91, 'K'], [0.53, 0.91, 0.67, 0.57, 'K'], [0.7, 0.57, 0.86, 1.025, 'K'],
  ],
  // 九條量自牌河：三列比六條分得開
  9: [[0, 0.31], [0.345, 0.655], [0.69, 1]].flatMap((span) => row3(span, ['G', 'R', 'K'], [0.155, 0.5, 0.845])),
});

/**
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 * @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r
 */
export function roundRectPath(c, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.lineTo(x + w - rr, y);
  c.arcTo(x + w, y, x + w, y + rr, rr);
  c.lineTo(x + w, y + h - rr);
  c.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  c.lineTo(x + rr, y + h);
  c.arcTo(x, y + h, x, y + h - rr, rr);
  c.lineTo(x, y + rr);
  c.arcTo(x, y, x + rr, y, rr);
  c.closePath();
}

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function disk(c, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {string} */ color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, Math.max(0.3, r), 0, Math.PI * 2);
  c.fill();
}

/**
 * 筒子的一顆：實心圓，四片沿對角線的白色花瓣（尖端靠圓心、外端圓，最寬處約在半徑一半），
 * 中間留出粗十字、外圈留邊。花瓣大小照參考影片量的白色比例（每一圈半徑、每個角度）。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 */
function rosette(c, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {string} */ color) {
  disk(c, x, y, r, color);
  c.fillStyle = PAPER;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    /** 沿對角線 s、垂直方向 t（以半徑計） @param {number} s @param {number} t @returns {[number, number]} */
    const at = (s, t) => [x + (ca * s - sa * t) * r, y + (sa * s + ca * t) * r];
    const tip = at(0.12, 0);
    const end = at(0.82, 0);
    const a1 = at(0.35, 0.3);
    const a2 = at(0.85, 0.32);
    const b1 = at(0.85, -0.32);
    const b2 = at(0.35, -0.3);
    c.beginPath();
    c.moveTo(tip[0], tip[1]);
    c.bezierCurveTo(a1[0], a1[1], a2[0], a2[1], end[0], end[1]);
    c.bezierCurveTo(b1[0], b1[1], b2[0], b2[1], tip[0], tip[1]);
    c.closePath();
    c.fill();
  }
}

/**
 * 一筒：綠色大圓、外圈一條細白環，十二片白色描邊的尖拱形花瓣從花心外圍往外開，紅色花心。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 */
function bigDot(c, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ R) {
  disk(c, cx, cy, R, INK.green);
  c.strokeStyle = PAPER;
  c.lineWidth = Math.max(0.5, R * 0.045);
  c.beginPath();
  c.arc(cx, cy, R * 0.885, 0, Math.PI * 2);
  c.stroke();
  const n = 12;
  const ri = R * 0.44;
  const rc = R * 0.74;
  const ro = R * 0.82;
  const half = Math.PI / n;
  /** @param {number} r @param {number} a @returns {[number, number]} */
  const at = (r, a) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  c.lineWidth = Math.max(0.5, R * 0.065);
  c.lineJoin = 'round';
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 - Math.PI / 2;
    const p0 = at(ri, a - half);
    const c0 = at(rc, a - half * 0.92);
    const tip = at(ro, a);
    const c1 = at(rc, a + half * 0.92);
    const p1 = at(ri, a + half);
    c.beginPath();
    c.moveTo(p0[0], p0[1]);
    c.quadraticCurveTo(c0[0], c0[1], tip[0], tip[1]);
    c.quadraticCurveTo(c1[0], c1[1], p1[0], p1[1]);
    c.stroke();
  }
  disk(c, cx, cy, R * 0.445, PAPER);
  rosette(c, cx, cy, R * 0.38, INK.red);
}

/**
 * 條子的一串竹節：從 (x0,y0) 到 (x1,y1) 等距排的圓圈（白心、粗的有色圈，相鄰的圈之間有一小段相連），
 * 兩端是整串的外緣。影片的竹節粗、每串約三節。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 */
function chain(c, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ sw, /** @type {string} */ color) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const lw = Math.max(0.6, sw * 0.3);
  const r = Math.max(0.4, sw / 2 - lw / 2);
  const n = Math.max(2, Math.round(len / (sw * 1.08)));
  const ux = len > 0 ? (x1 - x0) / len : 0;
  const uy = len > 0 ? (y1 - y0) / len : 1;
  const ax = x0 + ux * (sw / 2);
  const ay = y0 + uy * (sw / 2);
  const span = Math.max(0, len - sw);
  c.lineWidth = lw;
  c.strokeStyle = color;
  c.fillStyle = PAPER;
  c.beginPath();
  c.moveTo(ax, ay);
  c.lineTo(ax + ux * span, ay + uy * span);
  c.stroke();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    c.beginPath();
    c.arc(ax + ux * span * t, ay + uy * span * t, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
}

/** 量字用的字級（之後依目標框縮放） */
const GLYPH_PX = 100;

/**
 * 字在 GLYPH_PX 字級時的實際外框（textAlign center、textBaseline middle 時相對錨點）。
 * 沒有 actualBoundingBox 的環境（測試用的假 context）用估計值。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c @param {string} text
 */
function glyphMetrics(c, text) {
  const m = c.measureText(text);
  const left = m.actualBoundingBoxLeft ?? GLYPH_PX * 0.45;
  const right = m.actualBoundingBoxRight ?? GLYPH_PX * 0.45;
  const ascent = m.actualBoundingBoxAscent ?? GLYPH_PX * 0.43;
  const descent = m.actualBoundingBoxDescent ?? GLYPH_PX * 0.43;
  return { left, right, ascent, descent, w: Math.max(1, left + right), h: Math.max(1, ascent + descent) };
}

/**
 * 毛筆字：楷書字型量出實際外框後，水平、垂直分別縮放填滿目標框（影片的字比楷書窄長），
 * 再描一圈同色的邊讓筆畫變粗。weight 是描邊寬度（以 GLYPH_PX 字級計）。
 * fit 給另一個字時，縮放比例照那個字算（同一組字大小一致，例如一到九）。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 * @param {string} text @param {number} cx @param {number} cy @param {number} bw @param {number} bh
 * @param {string} color @param {number} weight
 * @param {{family?: 'ui'|'tile', fit?: string}} [o]
 */
function brush(c, text, cx, cy, bw, bh, color, weight, o = {}) {
  c.save();
  c.font = font(GLYPH_PX, o.family ?? 'tile', 'bold');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const g = glyphMetrics(c, text);
  const ref = o.fit ? glyphMetrics(c, o.fit) : g;
  const sx = Math.max(1e-3, bw / (ref.w + weight));
  const sy = Math.max(1e-3, bh / (ref.h + weight));
  c.translate(cx, cy);
  c.scale(sx, sy);
  c.translate(-(g.right - g.left) / 2, -(g.descent - g.ascent) / 2);
  c.lineJoin = 'round';
  c.lineWidth = weight;
  c.strokeStyle = color;
  c.strokeText(text, 0, 0);
  c.fillStyle = color;
  c.fillText(text, 0, 0);
  c.restore();
}

/**
 * 字牌的字框：[寬, 高, 描邊粗細, 中心 u, 中心 v]（寬高相對於圖案框）。
 * 北、南、中量自參考影片的手牌，西、發量自牌河（外框、墨量與重心都對過），東照字形比例推。
 * @type {Readonly<Record<string, [number, number, number, number, number]>>}
 */
const HONOR_BOX = Object.freeze({
  東: [0.75, 0.66, 1.5, 0.5, 0.5], 南: [0.75, 0.66, 1, 0.5, 0.493], 西: [0.8, 0.53, 2, 0.5, 0.5], 北: [0.72, 0.61, 2.5, 0.516, 0.47],
  中: [0.78, 0.686, 3.5, 0.5, 0.5], 發: [0.86, 0.6, 1.5, 0.5, 0.5],
});

/**
 * 在 (0,0,w,h) 的圖案框內畫出牌種圖案（圖案框是牌面扣掉上緣斜面與四周留白的範圍）。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 * @param {number} kind
 * @param {number} w
 * @param {number} h
 */
export function paintFace(c, kind, w, h) {
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (kind < 9) {
    // 數目字照「六」的字框（影片：寬 0.56、高 0.41）縮放，一到九大小一致；萬是紅字（寬 0.53、高 0.53）。
    // 外框、墨量與重心量自影片；影片的萬子整組比牌面中線偏右約 2 px
    brush(c, NUMERALS[kind], w * 0.52, h * 0.222, w * 0.56, h * 0.41, INK.black, 1.2, { fit: '六' });
    brush(c, '萬', w * 0.545, h * 0.755, w * 0.53, h * 0.53, INK.red, 2);
  } else if (kind < 18) {
    paintDots(c, kind - 8, w, h);
  } else if (kind < 27) {
    paintBamboo(c, kind - 17, w, h);
  } else if (kind < 33) {
    const name = NAMES[kind];
    const [bw, bh, weight, cu, cv] = HONOR_BOX[name] ?? [0.75, 0.62, 3, 0.5, 0.5];
    const color = kind === 31 ? INK.red : kind === 32 ? INK.green : INK.black;
    brush(c, name, w * cu, h * cv, w * bw, h * bh, color, weight);
  } else if (kind === 33) {
    whiteDragon(c, w, h);
  } else {
    // 花牌：春夏秋冬是紅字配黑數字、梅蘭菊竹是黑字配紅數字；數字在左上
    const season = kind < 38;
    brush(c, NAMES[kind], w * 0.57, h * 0.64, w * 0.66, h * 0.6, season ? INK.red : INK.black, 2.5);
    brush(c, String(((kind - 34) % 4) + 1), w * 0.17, h * 0.16, w * 0.2, h * 0.3, season ? INK.black : INK.red, 6, { family: 'ui' });
  }
  c.restore();
}

/**
 * 白板：黑色粗框、白色中心；粗框上每邊兩條白色描邊的膠囊（黑心），中間兩條短白條（量自參考影片）。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 */
function whiteDragon(c, /** @type {number} */ w, /** @type {number} */ h) {
  const m = Math.min(w, h);
  roundRectPath(c, w * 0.05, h * 0.045, w * 0.9, h * 0.951, m * 0.035);
  c.fillStyle = INK.black;
  c.fill();
  roundRectPath(c, w * 0.26, h * 0.21, w * 0.48, h * 0.62, m * 0.02);
  c.fillStyle = PAPER;
  c.fill();
  const lw = Math.max(0.5, Math.min(h * 0.074, w * 0.093) * 0.4);
  c.strokeStyle = PAPER;
  c.lineWidth = lw;
  const capsule = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ pw, /** @type {number} */ ph) => {
    roundRectPath(c, px + lw / 2, py + lw / 2, pw - lw, ph - lw, Math.min(pw - lw, ph - lw) / 2);
    c.stroke();
  };
  for (const [ya, yb] of [[0.102, 0.176], [0.864, 0.938]]) {
    const py = h * ya;
    const ph = h * (yb - ya);
    capsule(w * 0.114, py, w * 0.265, ph);
    capsule(w * 0.621, py, w * 0.265, ph);
    c.fillRect(w * 0.449, py, w * 0.03, ph);
    c.fillRect(w * 0.521, py, w * 0.03, ph);
  }
  for (const [xa, xb] of [[0.114, 0.207], [0.793, 0.886]]) {
    const px = w * xa;
    const pw = w * (xb - xa);
    capsule(px, h * 0.217, pw, h * 0.205);
    capsule(px, h * 0.618, pw, h * 0.205);
    c.fillRect(px, h * 0.473, pw, h * 0.022);
    c.fillRect(px, h * 0.545, pw, h * 0.022);
  }
}

/**
 * 筒子、條子的基準寬度：手牌的圖案框（約 61×76）是 61；平放的牌圖案框比較扁（透視），取寬與 0.8 倍高的幾何平均。
 * @param {number} w @param {number} h
 */
const baseSize = (w, h) => Math.sqrt(w * h * 0.8);

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function paintDots(c, /** @type {number} */ rank, /** @type {number} */ w, /** @type {number} */ h) {
  const S = baseSize(w, h);
  if (rank === 1) {
    bigDot(c, w / 2, h / 2, S * 0.49);
    return;
  }
  for (const [u, v, k, r] of DOTS[rank]) rosette(c, w * u, h * v, S * r, COLORS[k]);
}

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function paintBamboo(c, /** @type {number} */ rank, /** @type {number} */ w, /** @type {number} */ h) {
  const S = baseSize(w, h);
  if (rank === 1) {
    bird(c, w, h, S);
    return;
  }
  const sw = S * (rank === 8 ? 0.165 : 0.19);
  for (const [u0, v0, u1, v1, k] of STICKS[rank]) chain(c, w * u0, h * v0, w * u1, h * v1, sw, COLORS[k]);
}

/**
 * 一條：紅色的鳥停在綠色枝條上。頭在右上（有冠羽與眉），身體往左下收成尖尾，翅膀有羽紋；
 * 枝條從左下繞一個圈往右上彎、尾端捲起，身體下方垂著綠色尾羽。構圖比例量自參考影片，線條自己畫。
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c
 * @param {number} w @param {number} h @param {number} S
 */
function bird(c, w, h, S) {
  const X = (/** @type {number} */ u) => u * w;
  const Y = (/** @type {number} */ v) => v * h;
  const lw = Math.max(0.6, S * 0.043);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  /** 一段三次曲線：[u0,v0, u1,v1, u2,v2, u3,v3] @param {number[]} p @param {string} color @param {number} width */
  const curve = (p, color, width) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(X(p[0]), Y(p[1]));
    c.bezierCurveTo(X(p[2]), Y(p[3]), X(p[4]), Y(p[5]), X(p[6]), Y(p[7]));
    c.stroke();
  };
  /** 一段圓弧 @param {number} u @param {number} v @param {number} rad @param {number} a0 @param {number} a1 @param {string} color @param {number} width */
  const arc = (u, v, rad, a0, a1, color, width) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.arc(X(u), Y(v), S * rad, a0, a1);
    c.stroke();
  };
  const R = INK.red;
  const G = INK.green;
  // 綠色枝條與尾羽
  arc(0.1, 0.75, 0.055, Math.PI * 0.2, Math.PI * 1.9, G, lw);
  curve([0.15, 0.79, 0.36, 0.86, 0.6, 0.66, 0.9, 0.42], G, lw);
  arc(0.93, 0.37, 0.045, Math.PI * 0.6, Math.PI * 2.1, G, lw);
  for (const [u0, u1] of [[0.44, 0.4], [0.5, 0.47], [0.56, 0.54], [0.62, 0.62], [0.68, 0.69]]) {
    curve([u0, 0.6, u0, 0.72, u1, 0.84, u1, 0.97], G, lw * 0.8);
  }
  // 紅色的鳥
  arc(0.62, 0.21, 0.085, 0, Math.PI * 2, R, lw);
  disk(c, X(0.6), Y(0.225), S * 0.026, R);
  curve([0.66, 0.14, 0.69, 0.1, 0.72, 0.06, 0.74, 0.03], R, lw * 0.9);
  curve([0.38, 0.1, 0.41, 0.12, 0.44, 0.15, 0.47, 0.19], R, lw * 0.9);
  curve([0.55, 0.27, 0.44, 0.31, 0.37, 0.4, 0.38, 0.49], R, lw);
  curve([0.38, 0.49, 0.36, 0.56, 0.3, 0.6, 0.2, 0.64], R, lw);
  curve([0.69, 0.26, 0.77, 0.34, 0.74, 0.48, 0.62, 0.55], R, lw);
  curve([0.62, 0.55, 0.5, 0.6, 0.36, 0.62, 0.2, 0.64], R, lw);
  for (let i = 0; i < 4; i++) {
    const u = 0.47 + i * 0.065;
    curve([u, 0.34, u + 0.015, 0.39, u + 0.02, 0.44, u + 0.01, 0.5], R, lw * 0.8);
  }
}

function defaultCreateCanvas(/** @type {number} */ w, /** @type {number} */ h) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

export class TilePainter {
  /** @param {{createCanvas?: (w:number, h:number) => (HTMLCanvasElement|OffscreenCanvas|null)}} [options] */
  constructor(options = {}) {
    this.createCanvas = options.createCanvas ?? defaultCreateCanvas;
    this.pixelScale = 1;
    /** @type {Map<string, HTMLCanvasElement|OffscreenCanvas>} */
    this.cache = new Map();
  }

  /** 設定邏輯座標到實際像素的倍率（縮放 × DPR）。 */
  setPixelScale(/** @type {number} */ scale) {
    if (Math.abs(scale - this.pixelScale) > 1e-6) {
      this.pixelScale = scale;
      this.cache.clear();
    }
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{x:number, y:number, w:number, h:number, kind:number|null, style:string, edge?:number, front?:number, dim?:boolean|'idle', outline?:string, rotation?:number}} item
   */
  draw(ctx, item) {
    if (item.style === 'slat') {
      this.drawSlat(ctx, /** @type {any} */ (item));
      return;
    }
    if (item.rotation) {
      ctx.save();
      ctx.translate(item.x + item.w / 2, item.y + item.h / 2);
      ctx.rotate(item.rotation);
      this.drawUpright(ctx, { ...item, x: -item.h / 2, y: -item.w / 2, w: item.h, h: item.w });
      ctx.restore();
      return;
    }
    this.drawUpright(ctx, item);
  }

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{x:number, y:number, w:number, h:number, kind:number|null, style:string, edge?:number, front?:number, dim?:boolean|'idle', outline?:string}} item
   */
  drawUpright(ctx, item) {
    const { x, y, w, h } = item;
    const T = THEME.tile;
    const r = Math.max(1.5, Math.min(w, h) * 0.12);
    // canvas 的陰影參數不受座標轉換影響，要自己乘上像素倍率
    const ps = this.pixelScale;
    ctx.save();
    ctx.shadowColor = T.shadow;
    ctx.shadowBlur = Math.max(1.5, w * 0.08) * ps;
    ctx.shadowOffsetX = ps;
    ctx.shadowOffsetY = Math.max(1, h * 0.025) * ps;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = T.backDark;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    const edge = item.edge ?? 0;
    switch (item.style) {
      case 'stand': this.standBody(ctx, item, edge); break;
      case 'back': this.backBody(ctx, item, edge); break;
      default: this.flatBody(ctx, item, edge);
    }
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
    if (item.outline === 'selected' || item.outline === 'win' || item.outline === 'latest') {
      const color = item.outline === 'selected' ? T.selected : item.outline === 'win' ? T.win : T.latest;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10 * ps;
      ctx.strokeStyle = color;
      ctx.lineWidth = item.outline === 'latest' ? 2.2 : 3;
    } else {
      ctx.strokeStyle = T.outline;
      ctx.lineWidth = 1;
    }
    ctx.stroke();
    ctx.restore();

    if (item.dim) {
      ctx.save();
      roundRectPath(ctx, x, y, w, h, r);
      ctx.fillStyle = item.dim === 'idle' ? T.idle : T.dim;
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * 牌面左右兩緣稍暗（牌身的圓角）。
   * @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} w @param {number} h
   */
  sideShade(ctx, x, y, w, h) {
    const s = ctx.createLinearGradient(x, 0, x + w, 0);
    s.addColorStop(0, 'rgba(0,0,0,0.08)');
    s.addColorStop(0.1, 'rgba(0,0,0,0)');
    s.addColorStop(0.9, 'rgba(0,0,0,0)');
    s.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = s;
    ctx.fillRect(x, y, w, h);
  }

  /** 立牌（自己的手牌）：上緣是牌背色頂面，接著一條淺灰斜面，下方是白色牌面（越往下越暗一點）。 */
  standBody(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {any} */ item, /** @type {number} */ edge) {
    const { x, y, w, h } = item;
    const T = THEME.tile;
    const g = ctx.createLinearGradient(0, y, 0, y + edge);
    g.addColorStop(0, T.backLight);
    g.addColorStop(1, T.back);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, edge + 2);
    if (item.kind == null) {
      ctx.fillStyle = this.backGradient(ctx, y + edge, h - edge);
      ctx.fillRect(x, y + edge, w, h - edge);
      return;
    }
    const body = h - edge;
    const bevel = Math.max(1, body * 0.14);
    const b = ctx.createLinearGradient(0, y + edge, 0, y + edge + bevel);
    b.addColorStop(0, T.bevel[0]);
    b.addColorStop(1, T.bevel[1]);
    ctx.fillStyle = b;
    ctx.fillRect(x, y + edge, w, bevel);
    const f = ctx.createLinearGradient(0, y + edge + bevel, 0, y + h);
    f.addColorStop(0, T.face);
    f.addColorStop(0.55, '#ffffff');
    f.addColorStop(1, T.faceShade);
    ctx.fillStyle = f;
    ctx.fillRect(x, y + edge + bevel, w, body - bevel);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fillRect(x, y + edge + bevel, w, Math.max(0.8, h * 0.012));
    this.sideShade(ctx, x, y + edge, w, body);
    this.face(ctx, item.kind, x + w * 0.03, y + edge + body * 0.215, w * 0.94, body * 0.74);
  }

  /**
   * 平放的牌（副露、牌河、花牌）：上方白色牌面，下緣先是淺灰的前緣（front，預設牌高 14%），最下面是牌背色（edge）。
   */
  flatBody(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {any} */ item, /** @type {number} */ edge) {
    const { x, y, w, h } = item;
    const T = THEME.tile;
    ctx.fillStyle = T.back;
    ctx.fillRect(x, y + h - edge - 1, w, edge + 1);
    if (item.kind == null) {
      ctx.fillStyle = this.backGradient(ctx, y, h - edge);
      ctx.fillRect(x, y, w, h - edge);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x + w * 0.12, y + (h - edge) * 0.12, w * 0.76, Math.max(1, (h - edge) * 0.06));
      return;
    }
    const front = Math.max(0, Math.min(item.front ?? h * 0.14, h - edge - 2));
    const fh = h - edge - front;
    const f = ctx.createLinearGradient(0, y, 0, y + fh);
    f.addColorStop(0, '#ffffff');
    f.addColorStop(1, T.face);
    ctx.fillStyle = f;
    ctx.fillRect(x, y, w, fh);
    if (front > 0) {
      const fb = ctx.createLinearGradient(0, y + fh, 0, y + fh + front);
      fb.addColorStop(0, T.front[0]);
      fb.addColorStop(1, T.front[1]);
      ctx.fillStyle = fb;
      ctx.fillRect(x, y + fh, w, front);
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y + fh, w, Math.max(0.6, h * 0.01));
    }
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, y + h - edge - 1, w, 1);
    this.sideShade(ctx, x, y, w, h - edge);
    // 影片的平放牌（牌河、副露）圖案幾乎用滿白色牌面：從牌面頂端開始，寬 86%、高 92%
    this.face(ctx, item.kind, x + w * 0.07, y + fh * 0.01, w * 0.86, fh * 0.92);
  }

  /** 對家立牌的牌背：遠側頂面是白色細邊。 */
  backBody(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {any} */ item, /** @type {number} */ edge) {
    const { x, y, w, h } = item;
    ctx.fillStyle = this.backGradient(ctx, y, h);
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = THEME.tile.face;
    ctx.fillRect(x, y, w, Math.max(2, edge));
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x + w * 0.14, y + edge + h * 0.1, w * 0.72, Math.max(1, h * 0.05));
  }

  /**
   * 左右牌架上一片看不到的牌（參考畫面那條連續斜帶的一段）：白色牌頂＋朝桌心的牌背（＋一排最近那張的近端面）。
   * 沿牌架方向遠端亮、近端暗（一片片的立體感），橫跨牌架方向靠牌頂那一緣較暗；遠端接縫畫一條細線。
   * @param {CanvasRenderingContext2D} ctx
   * @param {{x:number, y:number, w:number, h:number, dim?:boolean,
   *   parts?: Array<{tone:string, points:number[][], along?:number[][], axis?:number[][]}>,
   *   farSeam?: {top:number[][]|null, back:number[][]|null}, innerEdge?: number[][]|null}} item
   */
  drawSlat(ctx, item) {
    const T = THEME.tile;
    const line = (/** @type {number[][]|null|undefined} */ seg, /** @type {string} */ color, /** @type {number} */ width, dy = 0) => {
      if (!seg) return;
      ctx.beginPath();
      ctx.moveTo(seg[0][0], seg[0][1] + dy);
      ctx.lineTo(seg[1][0], seg[1][1] + dy);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    const gradient = (/** @type {number[][]} */ seg, /** @type {Array<[number, string]>} */ stops) => {
      const g = ctx.createLinearGradient(seg[0][0], seg[0][1], seg[1][0], seg[1][1]);
      for (const [at, color] of stops) g.addColorStop(at, color);
      return g;
    };
    const vertical = [[item.x, item.y], [item.x, item.y + item.h]];
    ctx.save();
    ctx.lineCap = 'butt';
    // 牌架落在桌面上的影子
    line(item.innerEdge, 'rgba(0,0,0,0.3)', 3, 1.5);
    for (const part of item.parts ?? []) {
      const pts = part.points;
      if (!pts || pts.length < 3) continue;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      if (part.tone === 'back') {
        ctx.fillStyle = gradient(part.along ?? vertical, [[0, T.backLight], [0.5, T.back], [1, T.backDark]]);
        ctx.fill();
        ctx.fillStyle = gradient(part.axis ?? vertical, [[0, 'rgba(0,0,0,0.4)'], [0.2, 'rgba(0,0,0,0)'], [0.55, 'rgba(255,255,255,0.08)'], [1, 'rgba(0,0,0,0.18)']]);
      } else if (part.tone === 'end') {
        // 近端那一面：比牌頂暗，往下更暗
        const ys = pts.map((p) => p[1]);
        const xs = pts.map((p) => p[0]);
        ctx.fillStyle = gradient([[0, Math.min(...ys)], [0, Math.max(...ys)]], [[0, T.faceShade], [1, '#b4b4b0']]);
        ctx.fill();
        ctx.fillStyle = gradient([[Math.min(...xs), 0], [Math.max(...xs), 0]], [[0, 'rgba(0,0,0,0.06)'], [1, 'rgba(0,0,0,0.16)']]);
      } else {
        ctx.fillStyle = gradient(part.along ?? vertical, [[0, T.face], [1, T.faceShade]]);
        ctx.fill();
        ctx.fillStyle = gradient(part.axis ?? vertical, [[0, 'rgba(255,255,255,0.4)'], [1, 'rgba(0,0,0,0.08)']]);
      }
      ctx.fill();
      if (item.dim) {
        ctx.fillStyle = T.dim;
        ctx.fill();
      }
    }
    line(item.farSeam?.top, 'rgba(90,90,90,0.3)', 1);
    line(item.farSeam?.back, 'rgba(3,10,26,0.62)', 1);
    line(item.innerEdge, 'rgba(3,10,26,0.5)', 1);
    ctx.restore();
  }

  backGradient(/** @type {CanvasRenderingContext2D} */ ctx, /** @type {number} */ y, /** @type {number} */ h) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, THEME.tile.backLight);
    g.addColorStop(0.55, THEME.tile.back);
    g.addColorStop(1, THEME.tile.backDark);
    return g;
  }

  /**
   * 畫牌面圖案（快取成點陣圖）。
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} kind
   * @param {number} fx @param {number} fy @param {number} fw @param {number} fh
   */
  face(ctx, kind, fx, fy, fw, fh) {
    if (fw <= 0 || fh <= 0) return;
    const ps = this.pixelScale;
    // 點陣圖四周留白：竹節、筒子可以稍微畫出圖案框（影片就是這樣），超出牌身的部分由牌身的裁切擋掉
    const px = fw * FACE_PAD;
    const py = fh * FACE_PAD;
    const bw = fw + 2 * px;
    const bh = fh + 2 * py;
    const cw = Math.max(1, Math.round(bw * ps));
    const ch = Math.max(1, Math.round(bh * ps));
    const key = `${kind}|${cw}|${ch}`;
    let bitmap = this.cache.get(key);
    if (!bitmap) {
      const canvas = this.createCanvas(cw, ch);
      const c = canvas ? /** @type {CanvasRenderingContext2D|null} */ (canvas.getContext('2d')) : null;
      if (!canvas || !c) {
        ctx.save();
        ctx.translate(fx, fy);
        paintFace(ctx, kind, fw, fh);
        ctx.restore();
        return;
      }
      c.scale(cw / bw, ch / bh);
      c.translate(px, py);
      paintFace(c, kind, fw, fh);
      bitmap = canvas;
      if (this.cache.size > 900) this.cache.delete(/** @type {string} */ (this.cache.keys().next().value));
      this.cache.set(key, bitmap);
    }
    ctx.drawImage(bitmap, fx - px, fy - py, bw, bh);
  }
}
