// @ts-check
/**
 * 把 scene.js 產生的繪圖指令畫到 CanvasRenderingContext2D（只在瀏覽器使用）。
 * 呼叫前，ctx 的座標轉換必須已設成「1150×720 邏輯座標 → 實際像素」。
 * 這裡只照指令畫，不做版面決定，所以 groundTruth() 的座標就是畫出來的位置。
 */
import { WIDTH, HEIGHT } from './layout.js';
import { THEME, font } from './theme.js';
import { roundRectPath } from './tile-painter.js';

/** @typedef {import('./scene.js').Scene} Scene */
/** @typedef {import('./scene.js').SceneItem} SceneItem */
/** @typedef {import('./tile-painter.js').TilePainter} TilePainter */

/**
 * 桌面（透視梯形），邊線沿著左右兩家牌架的斜線。
 * @type {ReadonlyArray<readonly [number, number]>}
 */
export const TABLE_OUTLINE = Object.freeze([
  Object.freeze(/** @type {const} */ ([311, 150])),
  Object.freeze(/** @type {const} */ ([835, 150])),
  Object.freeze(/** @type {const} */ ([1100, 556])),
  Object.freeze(/** @type {const} */ ([66, 556])),
]);

/**
 * @typedef {Object} PaintOptions
 * @property {TilePainter} tilePainter
 * @property {number} [pixelScale]  邏輯座標 1 單位對應幾個實際像素（陰影要用）
 * @property {number|null} [hideTileId]  動畫中暫時不畫的牌（連同它的標記）
 * @property {SceneItem|null} [flying]  動畫中飛行的牌，最後畫
 * @property {{image: CanvasImageSource, opacity: number}|null} [overlay]  校準用的參考圖
 */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Scene} scene
 * @param {PaintOptions} options
 */
export function paintScene(ctx, scene, options) {
  const ps = options.pixelScale ?? 1;
  const hide = options.hideTileId ?? null;
  for (const item of scene.items) {
    if (hide != null && (item.tileId === hide || item.forTileId === hide)) continue;
    paintItem(ctx, item, options.tilePainter, ps);
  }
  if (options.flying) options.tilePainter.draw(ctx, /** @type {any} */ (options.flying));
  const overlay = options.overlay;
  if (overlay?.image) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, overlay.opacity));
    ctx.drawImage(overlay.image, 0, 0, WIDTH, HEIGHT);
    ctx.restore();
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {SceneItem} item
 * @param {TilePainter} tiles
 * @param {number} [ps]
 */
export function paintItem(ctx, item, tiles, ps = 1) {
  ctx.save();
  if (item.alpha != null) ctx.globalAlpha = item.alpha;
  switch (item.type) {
    case 'background':
      paintBackground(ctx);
      break;
    case 'band':
      paintBand(ctx, item);
      break;
    case 'rect':
      ctx.beginPath();
      ctx.rect(item.x, item.y, item.w, item.h);
      fillAndStroke(ctx, item, ps);
      break;
    case 'roundRect':
      roundRectPath(ctx, item.x, item.y, item.w, item.h, item.r ?? 0);
      fillAndStroke(ctx, item, ps);
      break;
    case 'circle':
      ctx.beginPath();
      ctx.arc(item.cx, item.cy, Math.max(0, item.r), 0, Math.PI * 2);
      fillAndStroke(ctx, item, ps);
      break;
    case 'arc':
      ctx.beginPath();
      ctx.arc(item.cx, item.cy, Math.max(0, item.r), item.start, item.end);
      ctx.lineCap = 'round';
      ctx.lineWidth = item.lineWidth ?? 2;
      ctx.strokeStyle = styleOf(ctx, item.stroke);
      ctx.stroke();
      break;
    case 'line':
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
      ctx.lineWidth = item.lineWidth ?? 1;
      ctx.strokeStyle = styleOf(ctx, item.stroke);
      ctx.stroke();
      break;
    case 'text':
      paintText(ctx, item);
      break;
    case 'tile':
      tiles.draw(ctx, /** @type {any} */ (item));
      break;
    case 'icon':
      paintIcon(ctx, item);
      break;
    case 'triangle':
      paintTriangle(ctx, item);
      break;
    default:
      break;
  }
  ctx.restore();
}

/**
 * 漸層規格轉 CanvasGradient；字串原樣回傳。
 * @param {CanvasRenderingContext2D} ctx
 * @param {any} spec
 * @returns {string|CanvasGradient}
 */
export function styleOf(ctx, spec) {
  if (!spec || typeof spec === 'string') return spec ?? 'transparent';
  const g = spec.kind === 'radial'
    ? ctx.createRadialGradient(spec.x0, spec.y0, spec.r0, spec.x1, spec.y1, spec.r1)
    : ctx.createLinearGradient(spec.x0, spec.y0, spec.x1, spec.y1);
  for (const [offset, color] of spec.stops) g.addColorStop(offset, color);
  return g;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {SceneItem} item
 * @param {number} ps
 */
function fillAndStroke(ctx, item, ps) {
  if (item.fill) {
    if (item.shadow) {
      ctx.shadowColor = item.shadow.color;
      ctx.shadowBlur = (item.shadow.blur ?? 0) * ps;
      ctx.shadowOffsetX = (item.shadow.x ?? 0) * ps;
      ctx.shadowOffsetY = (item.shadow.y ?? 0) * ps;
    }
    ctx.fillStyle = styleOf(ctx, item.fill);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }
  if (item.stroke) {
    ctx.lineWidth = item.lineWidth ?? 1;
    ctx.strokeStyle = styleOf(ctx, item.stroke);
    ctx.stroke();
  }
}

/** @param {CanvasRenderingContext2D} ctx */
function tablePath(ctx) {
  ctx.beginPath();
  TABLE_OUTLINE.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

/**
 * 原創背景：深青色房間、透視梯形牌桌、桌心淡金色菱形。沒有人物、風景或參考遊戲的元素。
 * @param {CanvasRenderingContext2D} ctx
 */
function paintBackground(ctx) {
  const F = THEME.felt;
  const B = THEME.background;
  const room = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  room.addColorStop(0, B.inner);
  room.addColorStop(1, B.outer);
  ctx.fillStyle = room;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = ctx.createRadialGradient(575, 40, 20, 575, 120, 620);
  glow.addColorStop(0, 'rgba(111,242,200,0.10)');
  glow.addColorStop(1, 'rgba(111,242,200,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 桌面
  tablePath(ctx);
  const felt = ctx.createRadialGradient(575, 330, 30, 575, 360, 640);
  felt.addColorStop(0, F.center);
  felt.addColorStop(0.55, F.mid);
  felt.addColorStop(1, F.edge);
  ctx.fillStyle = felt;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;
  ctx.strokeStyle = F.rim;
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(212,168,75,0.38)';
  ctx.stroke();

  // 桌心淡金色菱形
  ctx.save();
  ctx.translate(575, 318);
  ctx.strokeStyle = F.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -62);
  ctx.lineTo(62, 0);
  ctx.lineTo(0, 62);
  ctx.lineTo(-62, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const vignette = ctx.createRadialGradient(575, 360, 320, 575, 360, 780);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

/**
 * 動作列的半透明橫帶。
 * @param {CanvasRenderingContext2D} ctx
 * @param {SceneItem} item
 */
function paintBand(ctx, item) {
  const { y, h } = item;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(3,10,14,0.30)');
  g.addColorStop(0.5, 'rgba(3,10,14,0.62)');
  g.addColorStop(1, 'rgba(3,10,14,0.30)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y, WIDTH, h);
  const line = ctx.createLinearGradient(0, 0, WIDTH, 0);
  line.addColorStop(0, 'rgba(212,168,75,0)');
  line.addColorStop(0.5, 'rgba(212,168,75,0.55)');
  line.addColorStop(1, 'rgba(212,168,75,0)');
  ctx.fillStyle = line;
  ctx.fillRect(0, y, WIDTH, 1.5);
  ctx.fillRect(0, y + h - 1.5, WIDTH, 1.5);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {SceneItem} item
 */
function paintText(ctx, item) {
  ctx.font = font(item.size ?? 16, item.family ?? 'ui', item.weight ?? 'normal');
  ctx.textAlign = item.align ?? 'left';
  ctx.textBaseline = item.baseline ?? 'middle';
  const text = String(item.text ?? '');
  const max = item.maxWidth;
  if (item.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = item.strokeWidth ?? 3;
    ctx.strokeStyle = item.stroke;
    if (max) ctx.strokeText(text, item.x, item.y, max);
    else ctx.strokeText(text, item.x, item.y);
  }
  ctx.fillStyle = styleOf(ctx, item.color ?? THEME.panel.text);
  if (max) ctx.fillText(text, item.x, item.y, max);
  else ctx.fillText(text, item.x, item.y);
}

/**
 * 頂列的小圖示（自行繪製的幾何圖形）。
 * @param {CanvasRenderingContext2D} ctx
 * @param {SceneItem} item
 */
function paintIcon(ctx, item) {
  const { cx, cy } = item;
  const s = item.size ?? 16;
  ctx.fillStyle = item.color ?? THEME.panel.text;
  ctx.strokeStyle = item.color ?? THEME.panel.text;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (item.name) {
    case 'pause':
      roundRectPath(ctx, cx - s * 0.38, cy - s / 2, s * 0.27, s, s * 0.08);
      ctx.fill();
      roundRectPath(ctx, cx + s * 0.11, cy - s / 2, s * 0.27, s, s * 0.08);
      ctx.fill();
      break;
    case 'play':
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.32, cy - s / 2);
      ctx.lineTo(cx + s * 0.5, cy);
      ctx.lineTo(cx - s * 0.32, cy + s / 2);
      ctx.closePath();
      ctx.fill();
      break;
    case 'gear': {
      const outer = s / 2;
      const inner = s * 0.36;
      const teeth = 8;
      const step = (Math.PI * 2) / teeth;
      ctx.beginPath();
      for (let i = 0; i < teeth; i++) {
        const a = i * step;
        const pts = [[inner, a - step * 0.5], [outer, a - step * 0.22], [outer, a + step * 0.22], [inner, a + step * 0.5]];
        pts.forEach(([r, ang], j) => {
          const x = cx + Math.cos(ang) * r;
          const y = cy + Math.sin(ang) * r;
          if (i === 0 && j === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
      }
      ctx.closePath();
      ctx.lineWidth = Math.max(1.5, s * 0.09);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.15, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'eye':
    case 'eyeOff':
      ctx.lineWidth = Math.max(1.5, s * 0.09);
      ctx.beginPath();
      ctx.moveTo(cx - s / 2, cy);
      ctx.quadraticCurveTo(cx, cy - s * 0.56, cx + s / 2, cy);
      ctx.quadraticCurveTo(cx, cy + s * 0.56, cx - s / 2, cy);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.15, 0, Math.PI * 2);
      ctx.fill();
      if (item.name === 'eyeOff') {
        ctx.lineWidth = Math.max(2, s * 0.11);
        ctx.beginPath();
        ctx.moveTo(cx - s * 0.46, cy + s * 0.46);
        ctx.lineTo(cx + s * 0.46, cy - s * 0.46);
        ctx.stroke();
      }
      break;
    default:
      break;
  }
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {SceneItem} item
 */
function paintTriangle(ctx, item) {
  const { cx, cy } = item;
  const h = (item.size ?? 8) / 2;
  /** @type {Record<string, number[][]>} */
  const shapes = {
    down: [[cx - h, cy - h], [cx + h, cy - h], [cx, cy + h]],
    up: [[cx - h, cy + h], [cx + h, cy + h], [cx, cy - h]],
    left: [[cx + h, cy - h], [cx + h, cy + h], [cx - h, cy]],
    right: [[cx - h, cy - h], [cx - h, cy + h], [cx + h, cy]],
  };
  const pts = shapes[item.dir] ?? shapes.down;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  ctx.lineTo(pts[1][0], pts[1][1]);
  ctx.lineTo(pts[2][0], pts[2][1]);
  ctx.closePath();
  ctx.fillStyle = styleOf(ctx, item.fill ?? THEME.accent.amber);
  ctx.fill();
  if (item.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = item.lineWidth ?? 1.2;
    ctx.strokeStyle = item.stroke;
    ctx.stroke();
  }
}
