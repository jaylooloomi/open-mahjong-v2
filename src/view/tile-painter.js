// @ts-check
/**
 * 以程式繪製牌面（原創樣式）：牌身、立體邊、牌背與各牌種圖案。只在瀏覽器（canvas）使用。
 * 牌面圖案依實際像素大小快取成小點陣圖，縮放或 DPR 改變時清空。
 */
import { NAMES } from '../core/tiles.js';
import { THEME, font } from './theme.js';

const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const INK = THEME.ink;
const DOT_COLORS = Object.freeze({ b: INK.blue, g: INK.green, r: INK.red });

/** 筒子圓點：[u, v, 顏色]，r 為相對半徑。 */
const DOT_LAYOUTS = Object.freeze({
  2: { r: 0.19, pts: [[0.5, 0.27, 'g'], [0.5, 0.73, 'b']] },
  3: { r: 0.155, pts: [[0.25, 0.2, 'b'], [0.5, 0.5, 'r'], [0.75, 0.8, 'g']] },
  4: { r: 0.165, pts: [[0.29, 0.27, 'b'], [0.71, 0.27, 'g'], [0.29, 0.73, 'g'], [0.71, 0.73, 'b']] },
  5: { r: 0.145, pts: [[0.26, 0.21, 'b'], [0.74, 0.21, 'g'], [0.5, 0.5, 'r'], [0.26, 0.79, 'g'], [0.74, 0.79, 'b']] },
  6: { r: 0.14, pts: [[0.29, 0.17, 'g'], [0.71, 0.17, 'g'], [0.29, 0.52, 'r'], [0.71, 0.52, 'r'], [0.29, 0.83, 'r'], [0.71, 0.83, 'r']] },
  7: { r: 0.12, pts: [[0.22, 0.12, 'g'], [0.5, 0.23, 'g'], [0.78, 0.34, 'g'], [0.29, 0.6, 'r'], [0.71, 0.6, 'r'], [0.29, 0.86, 'r'], [0.71, 0.86, 'r']] },
  8: { r: 0.12, pts: [[0.29, 0.12, 'b'], [0.71, 0.12, 'b'], [0.29, 0.37, 'b'], [0.71, 0.37, 'b'], [0.29, 0.63, 'b'], [0.71, 0.63, 'b'], [0.29, 0.88, 'b'], [0.71, 0.88, 'b']] },
  9: { r: 0.125, pts: [[0.2, 0.17, 'b'], [0.5, 0.17, 'b'], [0.8, 0.17, 'b'], [0.2, 0.5, 'r'], [0.5, 0.5, 'r'], [0.8, 0.5, 'r'], [0.2, 0.83, 'g'], [0.5, 0.83, 'g'], [0.8, 0.83, 'g']] },
});

/** 條子：[u, v, 顏色]，rows 決定竹節長度，w 為相對寬度。 */
const STICK_LAYOUTS = Object.freeze({
  2: { rows: 2, w: 0.15, pts: [[0.5, 0.28, 'g'], [0.5, 0.72, 'g']] },
  3: { rows: 2, w: 0.15, pts: [[0.5, 0.28, 'g'], [0.29, 0.72, 'g'], [0.71, 0.72, 'g']] },
  4: { rows: 2, w: 0.15, pts: [[0.29, 0.28, 'g'], [0.71, 0.28, 'b'], [0.29, 0.72, 'b'], [0.71, 0.72, 'g']] },
  5: { rows: 2, w: 0.14, pts: [[0.23, 0.28, 'g'], [0.77, 0.28, 'b'], [0.5, 0.5, 'r'], [0.23, 0.72, 'b'], [0.77, 0.72, 'g']] },
  6: { rows: 2, w: 0.14, pts: [[0.2, 0.28, 'g'], [0.5, 0.28, 'g'], [0.8, 0.28, 'g'], [0.2, 0.72, 'b'], [0.5, 0.72, 'b'], [0.8, 0.72, 'b']] },
  7: { rows: 3, w: 0.14, pts: [[0.5, 0.17, 'r'], [0.2, 0.5, 'g'], [0.5, 0.5, 'b'], [0.8, 0.5, 'g'], [0.2, 0.83, 'g'], [0.5, 0.83, 'b'], [0.8, 0.83, 'g']] },
  8: { rows: 2, w: 0.12, pts: [[0.17, 0.28, 'g'], [0.39, 0.28, 'b'], [0.61, 0.28, 'b'], [0.83, 0.28, 'g'], [0.17, 0.72, 'g'], [0.39, 0.72, 'b'], [0.61, 0.72, 'b'], [0.83, 0.72, 'g']] },
  9: { rows: 3, w: 0.14, pts: [[0.2, 0.17, 'g'], [0.5, 0.17, 'r'], [0.8, 0.17, 'g'], [0.2, 0.5, 'g'], [0.5, 0.5, 'r'], [0.8, 0.5, 'g'], [0.2, 0.83, 'g'], [0.5, 0.83, 'r'], [0.8, 0.83, 'g']] },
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

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function dot(c, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {string} */ color) {
  disk(c, x, y, r, color);
  disk(c, x, y, r * 0.68, THEME.tile.face);
  disk(c, x, y, r * 0.42, color);
  disk(c, x - r * 0.16, y - r * 0.16, r * 0.13, 'rgba(255,255,255,0.75)');
}

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function stick(c, /** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ sw, /** @type {number} */ sh, /** @type {string} */ color) {
  c.fillStyle = color;
  roundRectPath(c, cx - sw / 2, cy - sh / 2, sw, sh, sw / 2);
  c.fill();
  c.strokeStyle = THEME.tile.face;
  c.lineWidth = Math.max(0.7, sw * 0.17);
  for (const t of [0.34, 0.66]) {
    const y = cy - sh / 2 + sh * t;
    c.beginPath();
    c.moveTo(cx - sw * 0.5, y);
    c.lineTo(cx + sw * 0.5, y);
    c.stroke();
  }
  c.strokeStyle = 'rgba(255,255,255,0.45)';
  c.lineWidth = Math.max(0.5, sw * 0.12);
  c.beginPath();
  c.moveTo(cx - sw * 0.16, cy - sh / 2 + sw * 0.5);
  c.lineTo(cx - sw * 0.16, cy + sh / 2 - sw * 0.5);
  c.stroke();
}

/**
 * 在 (0,0,w,h) 的牌面範圍內畫出牌種圖案。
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
    c.fillStyle = INK.navy;
    c.font = font(Math.min(w * 0.72, h * 0.42), 'tile', 'bold');
    c.fillText(NUMERALS[kind], w / 2, h * 0.29);
    c.fillStyle = INK.red;
    c.font = font(Math.min(w * 0.8, h * 0.45), 'tile', 'bold');
    c.fillText('萬', w / 2, h * 0.73);
  } else if (kind < 18) {
    paintDots(c, kind - 8, w, h);
  } else if (kind < 27) {
    paintBamboo(c, kind - 17, w, h);
  } else if (kind < 31) {
    glyph(c, NAMES[kind], INK.navy, w, h);
  } else if (kind === 31) {
    glyph(c, '中', INK.red, w, h);
  } else if (kind === 32) {
    glyph(c, '發', INK.green, w, h);
  } else if (kind === 33) {
    const lw = Math.max(1.1, Math.min(w, h) * 0.07);
    c.strokeStyle = INK.white;
    c.lineWidth = lw;
    c.strokeRect(w * 0.17, h * 0.15, w * 0.66, h * 0.7);
    c.lineWidth = lw * 0.55;
    c.strokeRect(w * 0.27, h * 0.23, w * 0.46, h * 0.54);
  } else {
    const color = THEME.flower[kind - 34] ?? INK.navy;
    c.fillStyle = color;
    c.font = font(Math.min(w * 0.74, h * 0.52), 'tile', 'bold');
    c.fillText(NAMES[kind], w / 2, h * 0.58);
    c.font = font(Math.max(5, Math.min(w * 0.3, h * 0.2)), 'ui', 'bold');
    c.fillText(String(((kind - 34) % 4) + 1), w * 0.2, h * 0.15);
    c.strokeStyle = color;
    c.lineWidth = Math.max(0.5, w * 0.025);
    c.beginPath();
    c.moveTo(w * 0.62, h * 0.12);
    c.lineTo(w * 0.86, h * 0.12);
    c.stroke();
  }
  c.restore();
}

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function glyph(c, /** @type {string} */ text, /** @type {string} */ color, /** @type {number} */ w, /** @type {number} */ h) {
  c.fillStyle = color;
  c.font = font(Math.min(w * 0.88, h * 0.64), 'tile', 'bold');
  c.fillText(text, w / 2, h * 0.53);
}

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function paintDots(c, /** @type {number} */ rank, /** @type {number} */ w, /** @type {number} */ h) {
  const base = Math.min(w, h * 0.62);
  if (rank === 1) {
    const R = Math.min(w, h * 0.8) * 0.43;
    const cx = w / 2;
    const cy = h / 2;
    disk(c, cx, cy, R, INK.green);
    disk(c, cx, cy, R * 0.86, THEME.tile.face);
    disk(c, cx, cy, R * 0.74, INK.red);
    disk(c, cx, cy, R * 0.6, THEME.tile.face);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      disk(c, cx + Math.cos(a) * R * 0.42, cy + Math.sin(a) * R * 0.42, R * 0.09, INK.blue);
    }
    disk(c, cx, cy, R * 0.22, INK.red);
    disk(c, cx, cy, R * 0.1, THEME.tile.face);
    return;
  }
  const layout = DOT_LAYOUTS[/** @type {2|3|4|5|6|7|8|9} */ (rank)];
  for (const [u, v, k] of layout.pts) dot(c, w * /** @type {number} */ (u), h * /** @type {number} */ (v), layout.r * base, DOT_COLORS[/** @type {'b'|'g'|'r'} */ (k)]);
}

/** @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} c */
function paintBamboo(c, /** @type {number} */ rank, /** @type {number} */ w, /** @type {number} */ h) {
  if (rank === 1) {
    const cx = w / 2;
    const sw = Math.min(w * 0.22, h * 0.14);
    const sh = h * 0.72;
    for (const side of [-1, 1]) {
      c.fillStyle = INK.green;
      c.beginPath();
      c.ellipse(cx + side * sw * 1.05, h * 0.47, sw * 0.95, sw * 0.36, side * -0.75, 0, Math.PI * 2);
      c.fill();
    }
    stick(c, cx, h / 2 + h * 0.03, sw, sh, INK.green);
    disk(c, cx, h * 0.5, sw * 0.32, INK.red);
    disk(c, cx, h * 0.12, sw * 0.42, INK.red);
    disk(c, cx, h * 0.12, sw * 0.18, THEME.tile.face);
    return;
  }
  const layout = STICK_LAYOUTS[/** @type {2|3|4|5|6|7|8|9} */ (rank)];
  const sw = Math.max(1.5, layout.w * Math.min(w, h * 0.66));
  const sh = h * (layout.rows === 2 ? 0.36 : 0.26);
  const colors = { g: INK.green, b: INK.blue, r: INK.red };
  for (const [u, v, k] of layout.pts) stick(c, w * /** @type {number} */ (u), h * /** @type {number} */ (v), sw, sh, colors[/** @type {'g'|'b'|'r'} */ (k)]);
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
   * @param {{x:number, y:number, w:number, h:number, kind:number|null, style:string, edge?:number, dim?:boolean, outline?:string, rotation?:number}} item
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
   * @param {{x:number, y:number, w:number, h:number, kind:number|null, style:string, edge?:number, dim?:boolean, outline?:string}} item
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
      ctx.fillStyle = T.dim;
      ctx.fill();
      ctx.restore();
    }
  }

  /** 立牌（自己的手牌）：上緣是牌背色頂面，下方是牌面。 */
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
    const f = ctx.createLinearGradient(0, y + edge, 0, y + h);
    f.addColorStop(0, T.face);
    f.addColorStop(1, T.faceShade);
    ctx.fillStyle = f;
    ctx.fillRect(x, y + edge, w, h - edge);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(x, y + edge, w, 1.2);
    this.face(ctx, item.kind, x + w * 0.06, y + edge + h * 0.05, w * 0.88, h - edge - h * 0.1);
  }

  /** 平放的牌（副露、牌河、花牌）：上方牌面，下緣是牌背色側面。 */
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
    const f = ctx.createLinearGradient(0, y, 0, y + h - edge);
    f.addColorStop(0, T.face);
    f.addColorStop(1, T.faceShade);
    ctx.fillStyle = f;
    ctx.fillRect(x, y, w, h - edge);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, y + h - edge - 1, w, 1);
    const inset = Math.max(1, w * 0.07);
    this.face(ctx, item.kind, x + inset, y + Math.max(1, (h - edge) * 0.06), w - inset * 2, (h - edge) * 0.88);
  }

  /** 對家立牌的牌背：遠側頂面是象牙色細邊。 */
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
   * 左右牌架上一片看不到的牌（參考畫面那條連續斜帶的一段）：米色牌頂＋朝桌心的牌背（＋一排最近那張的近端面）。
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
        // 近端那一面：米色、比牌頂暗，往下更暗
        const ys = pts.map((p) => p[1]);
        const xs = pts.map((p) => p[0]);
        ctx.fillStyle = gradient([[0, Math.min(...ys)], [0, Math.max(...ys)]], [[0, T.faceShade], [1, '#b8ae98']]);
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
    line(item.farSeam?.top, 'rgba(90,70,40,0.3)', 1);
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
    const cw = Math.max(1, Math.round(fw * ps));
    const ch = Math.max(1, Math.round(fh * ps));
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
      c.scale(cw / fw, ch / fh);
      paintFace(c, kind, fw, fh);
      bitmap = canvas;
      if (this.cache.size > 900) this.cache.delete(/** @type {string} */ (this.cache.keys().next().value));
      this.cache.set(key, bitmap);
    }
    ctx.drawImage(bitmap, fx, fy, fw, fh);
  }
}
