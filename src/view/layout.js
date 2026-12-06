// @ts-check
/**
 * 1150×720 邏輯座標的版面幾何（純資料與純函式，Node 與瀏覽器共用）。
 *
 * 主要數值量自參考畫面（使用者辨識程式 open-mahjong/src/phase1 的座標模型）：
 * 手牌槽位、副露起點、花牌列、四家牌河格線、動作列按鈕、倒數位置、剩餘牌數框。
 * 其他元素（對手牌架、座位徽章、面板）為本沙盒自行設計，放在不與上述元素重疊的位置。
 *
 * 畫面相對位置 position：0 下（觀看者）、1 右（下家）、2 上（對家）、3 左（上家）。
 */

export const WIDTH = 1150;
export const HEIGHT = 720;
export const ASPECT = WIDTH / HEIGHT;

export const POSITION = Object.freeze({ BOTTOM: 0, RIGHT: 1, TOP: 2, LEFT: 3 });
export const POSITION_NAMES = Object.freeze(['bottom', 'right', 'top', 'left']);

/** 座位 → 畫面位置。viewer < 0（旁觀）時座位 0 在下方。 */
export function relativePosition(/** @type {number} */ seat, /** @type {number} */ viewer) {
  return viewer < 0 ? seat : (seat - viewer + 4) % 4;
}

/** 畫面位置 → 座位。 */
export function seatAtPosition(/** @type {number} */ position, /** @type {number} */ viewer) {
  return viewer < 0 ? position : (viewer + position) % 4;
}

/** @typedef {{x:number, y:number, w:number, h:number}} Rect */

// ── 下方（觀看者）手牌 ──────────────────────────────────────────────
export const HAND = Object.freeze({
  slots: 16,
  tileW: 65,
  tileH: 113, // 556..669，上緣 10 px 為牌背色（站立牌的頂面）
  top: 556,
  edge: 10,
  raise: 18, // 選起的牌上浮
  hoverRaise: 6,
  extraX: 1076, // 剛摸到／吃碰後待打的第 17 張
});

export const handSlotX = (/** @type {number} */ i) => Math.round(7 + 65.625 * i);
export const HAND_SLOT_X = Object.freeze(Array.from({ length: 16 }, (_, i) => handSlotX(i)));

/**
 * 下方手牌的槽位：暗手從槽位 3×副露數 起排到 15（靠右對齊）。
 * @param {number} meldCount
 * @param {number} mainCount 不含另放那張的暗手張數
 * @returns {number[]} 每張牌的 x
 */
export function bottomHandXs(meldCount, mainCount) {
  const first = Math.max(0, 16 - mainCount);
  return Array.from({ length: mainCount }, (_, j) => handSlotX(Math.min(15, first + j)));
}

/** 下方暗手可用的槽位數。 */
export const bottomHandCapacity = (/** @type {number} */ meldCount) => Math.max(0, 16 - 3 * meldCount);

// ── 下方副露 ────────────────────────────────────────────────────────
export const MELD = Object.freeze({
  starts: Object.freeze([12, 204, 396, 588, 780]),
  tileW: 56,
  pitch: 57,
  top: 587,
  h: 79, // 587..666，下緣 10 px 牌背色
  edge: 10,
  raisedTop: 556, // 槓的第四張疊在中間那張上
  raisedH: 86,
  raisedEdge: 11,
});

// ── 下方花牌 ────────────────────────────────────────────────────────
export const FLOWER = Object.freeze({ x: 232, dx: 36, y: 484, w: 35, h: 49, edge: 7 });
export const bottomFlowerRect = (/** @type {number} */ i) => ({ x: FLOWER.x + FLOWER.dx * i, y: FLOWER.y, w: FLOWER.w, h: FLOWER.h });

// ── 對手花牌（本沙盒設計：牌架內側的小牌列）──────────────────────────
export const OPPONENT_FLOWER = Object.freeze({
  top: { x: 742, dx: -21, y: 213, w: 20, h: 22 },
  left: { x: 318, dx: -9, y: 246, dy: 17, w: 20, h: 24 },
  right: { x: 820, dx: 7, y: 246, dy: 17, w: 20, h: 24 },
});

/** @returns {Rect} */
export function opponentFlowerRect(/** @type {number} */ position, /** @type {number} */ i) {
  if (position === POSITION.TOP) {
    const g = OPPONENT_FLOWER.top;
    return { x: g.x + g.dx * i, y: g.y, w: g.w, h: g.h };
  }
  const g = position === POSITION.LEFT ? OPPONENT_FLOWER.left : OPPONENT_FLOWER.right;
  return { x: g.x + g.dx * i, y: g.y + g.dy * i, w: g.w, h: g.h };
}

// ── 牌河 ────────────────────────────────────────────────────────────
export const RIVER = Object.freeze({ tileW: 35, tileH: 50, edge: 10 });

/**
 * 依畫面位置排列：下、右、上、左。
 * 左右兩家每排 6 格：最內側那格停在倒數圓盤外（圓盤在桌面正中央），牌河再長也不會被蓋住。
 */
export const RIVER_GRIDS = Object.freeze([
  Object.freeze({ x: 251, y: 441, dx: 36, dy: 40, cols: 10 }),
  Object.freeze({ x: 804, y: 317, dx: -36, dy: 40, cols: 6 }),
  Object.freeze({ x: 721, y: 236, dx: -36, dy: 40, cols: 7 }),
  Object.freeze({ x: 312, y: 317, dx: 36, dy: 40, cols: 6 }),
]);

/**
 * 牌河每張牌的左上角。兩排放得下時完全照格線；超過兩排時壓縮間距，維持在原區域內。
 * 下方第二排從花牌之後開始，兩者不重疊。
 * @param {number} position
 * @param {number} count
 * @param {number} [bottomFlowerCount]
 * @returns {Array<{x:number, y:number, row:number}>}
 */
export function riverPositions(position, count, bottomFlowerCount = 0) {
  const g = RIVER_GRIDS[position];
  const row1Start = position === POSITION.BOTTOM ? Math.min(Math.max(0, bottomFlowerCount), g.cols - 2) : 0;
  const cap0 = g.cols;
  const cap1 = g.cols - row1Start;
  /** @type {Array<{x:number, y:number, row:number}>} */
  const out = [];
  if (count <= cap0 + cap1) {
    for (let i = 0; i < count; i++) {
      if (i < cap0) out.push({ x: g.x + i * g.dx, y: g.y, row: 0 });
      else out.push({ x: g.x + (i - cap0 + row1Start) * g.dx, y: g.y + g.dy, row: 1 });
    }
    return out;
  }
  const n0 = Math.ceil((count * cap0) / (cap0 + cap1));
  const n1 = count - n0;
  const pitch0 = n0 > 1 ? ((cap0 - 1) * g.dx) / (n0 - 1) : 0;
  const start1 = g.x + row1Start * g.dx;
  const pitch1 = n1 > 1 ? ((g.cols - 1 - row1Start) * g.dx) / (n1 - 1) : 0;
  for (let i = 0; i < n0; i++) out.push({ x: g.x + i * pitch0, y: g.y, row: 0 });
  for (let i = 0; i < n1; i++) out.push({ x: start1 + i * pitch1, y: g.y + g.dy, row: 1 });
  return out;
}

// ── 動作列 ──────────────────────────────────────────────────────────
/** 可以吃、碰、槓、胡（或搶槓）時，把那張牌放大顯示在桌面上方中央（參考畫面的位置與大小）。 */
export const CLAIM_SPOTLIGHT = Object.freeze({ cx: 575, cy: 206, r: 74, tileW: 78, tileH: 102 });

export const ACTION_BAR = Object.freeze({
  top: 427,
  bottom: 550,
  centerY: 490,
  radius: 48,
  order: Object.freeze(['chow', 'pong', 'kong', 'ready', 'win']),
  x: Object.freeze({ chow: 137, pong: 317, kong: 497, ready: 676, win: 856 }),
  labels: Object.freeze({ chow: '吃', pong: '碰', kong: '槓', ready: '聽' }),
  cancel: Object.freeze({ cx: 1035, cy: 490, w: 84, h: 40 }),
  /** 選吃／槓組合時取代五顆按鈕，放在動作列中間（不蓋到倒數）。 */
  variants: Object.freeze({ top: 465, h: 50, gap: 14 }),
  hintY: 447,
  /** 聽牌預覽：沒有按鈕時放在動作列；有按鈕時放在動作列上方、倒數右側。 */
  preview: Object.freeze({ top: 463, h: 54 }),
  previewAbove: Object.freeze({ top: 370, h: 54 }),
});

// ── 倒數 ────────────────────────────────────────────────────────────
/** 倒數圓盤固定在桌面中央（參考畫面的位置）；輪到別家時在圓盤邊緣加一個指向那家的箭頭。 */
export const TIMER = Object.freeze({
  size: 70,
  center: Object.freeze([575, 376]),
});

// ── 頂列 ────────────────────────────────────────────────────────────
export const TOP_BAR = Object.freeze({
  height: 62,
  pause: Object.freeze({ x: 10, y: 12, w: 42, h: 40 }),
  autoPlay: Object.freeze({ x: 62, y: 12, w: 88, h: 40 }),
  scoreboard: Object.freeze({ x: 160, y: 12, w: 88, h: 40 }),
  counter: Object.freeze({ x: 757, y: 10, w: 85, h: 40 }),
  settings: Object.freeze({ cx: 1055, cy: 33, r: 21 }),
  mode: Object.freeze({ cx: 1115, cy: 33, r: 21 }),
  titleY: 14,
});

// ── 狀態列 ──────────────────────────────────────────────────────────
export const STATUS_BAR = Object.freeze({
  y: 676,
  h: 44,
  windBadge: Object.freeze({ x: 1058, y: 678, w: 82, h: 27 }),
});

// ── 座位徽章（本沙盒設計，無人物）────────────────────────────────────
export const BADGES = Object.freeze([
  null,
  Object.freeze({ cx: 1060, cy: 260, r: 28 }),
  Object.freeze({ cx: 575, cy: 60, r: 28 }),
  Object.freeze({ cx: 90, cy: 230, r: 28 }),
]);

// ── 對手牌架 ────────────────────────────────────────────────────────
/** 上方牌架：牌背 x = 396 + 24.75 × 槽位，另放那張在 x = 352。 */
export const TOP_RACK = Object.freeze({ x0: 396, dx: 24.75, y: 170, w: 24, h: 42, extraX: 352, slots: 17 });

/** 左右牌架：沿斜線排列並依遠近縮放（透視感）。 */
export const SIDE_RACK = Object.freeze({
  slots: 17,
  extraT: 17.6,
  baseW: 30,
  baseH: 21,
  left: Object.freeze({ x0: 300, y0: 205, dx: -8.2, dy: 13.7, s0: 0.88, s1: 1.12 }),
  right: Object.freeze({ x0: 1012, y0: 457, dx: -9.3, dy: -14.2, s0: 1.12, s1: 0.88 }),
});

/**
 * 對手牌架槽位，依「該玩家自己的左→右」排列（副露在左端）。
 * @param {number} position 1 右、2 上、3 左
 * @param {number} t 槽位（可為小數；SIDE_RACK.extraT 是另放那張）
 * @returns {Rect & {cx:number, cy:number, scale:number}}
 */
export function rackSlot(position, t) {
  if (position === POSITION.TOP) {
    const x = t >= TOP_RACK.slots ? TOP_RACK.extraX : TOP_RACK.x0 + TOP_RACK.dx * (16 - t);
    return { x, y: TOP_RACK.y, w: TOP_RACK.w, h: TOP_RACK.h, cx: x + TOP_RACK.w / 2, cy: TOP_RACK.y + TOP_RACK.h / 2, scale: 1 };
  }
  const g = position === POSITION.LEFT ? SIDE_RACK.left : SIDE_RACK.right;
  const cx = g.x0 + g.dx * t;
  const cy = g.y0 + g.dy * t;
  const scale = g.s0 + (g.s1 - g.s0) * Math.min(1, t / 16);
  const w = SIDE_RACK.baseW * scale;
  const h = SIDE_RACK.baseH * scale;
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, scale };
}

/** 對手副露第 k 組的中心點（佔三個槽位）。 */
export function rackMeldCenter(/** @type {number} */ position, /** @type {number} */ k) {
  const a = rackSlot(position, 3 * k);
  const b = rackSlot(position, 3 * k + 2);
  return { cx: (a.cx + b.cx) / 2, cy: (a.cy + b.cy) / 2, scale: (a.scale + b.scale) / 2 };
}

// ── 面板 ────────────────────────────────────────────────────────────
export const PANELS = Object.freeze({
  settlement: Object.freeze({ x: 150, y: 76, w: 850, h: 568 }),
  scoreboard: Object.freeze({ x: 170, y: 86, w: 810, h: 548 }),
  settings: Object.freeze({ x: 330, y: 150, w: 490, h: 400 }),
});

// ── 縮放與座標換算 ──────────────────────────────────────────────────
/** 等比縮放到 viewW×viewH 內的倍率。 */
export function fitScale(/** @type {number} */ viewW, /** @type {number} */ viewH) {
  if (!(viewW > 0) || !(viewH > 0)) return 0;
  return Math.min(viewW / WIDTH, viewH / HEIGHT);
}

/**
 * 等比置中（上下或左右留黑邊）。
 * @param {number} viewW
 * @param {number} viewH
 * @param {number|null} [fixedScale] 指定倍率時不自動縮放（例如 1 = 原尺寸 1150×720）
 */
export function letterbox(viewW, viewH, fixedScale = null) {
  const scale = fixedScale && fixedScale > 0 ? fixedScale : fitScale(viewW, viewH);
  const width = WIDTH * scale;
  const height = HEIGHT * scale;
  return {
    scale,
    width,
    height,
    offsetX: width <= viewW ? (viewW - width) / 2 : 0,
    offsetY: height <= viewH ? (viewH - height) / 2 : 0,
  };
}

/** 視窗座標（相對畫布左上角的 CSS px）→ 邏輯座標。 */
export function toLogical(/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ cssWidth, /** @type {number} */ cssHeight) {
  return { x: (px / cssWidth) * WIDTH, y: (py / cssHeight) * HEIGHT };
}
