// @ts-check
/**
 * 逐元素比對同一秒的影片畫面與重播畫面（純函式；瀏覽器與 Node 共用）。
 *
 * 每個元素（一格手牌、一格牌河、倒數、按鈕、剩餘張數……）在參考影片裡的位置是固定的（reference.js）。
 * 兩邊用同一套判斷：
 *   1. 有沒有出現：指定的框裡某種顏色的像素夠不夠多（例如牌面、倒數的紅、按鈕的深色圓底）。
 *   2. 兩邊都有：在重播上把框上下左右移動幾 px，找跟影片最像的位置（亮度的正規化相關係數）。
 *      夠像（同一張牌、同一個數字）而且偏移在容許範圍內才算對上；需要時再比明暗（手牌變灰）。
 * 兩邊都沒有的元素不計分；只有一邊有就是錯（少了或多了）。
 */
import { bestShift, chromaOf, clampBox, lumaImage, lumaOf } from './pixels.js';

/** @typedef {import('./pixels.js').RGBAImage} RGBAImage */
/** @typedef {import('./pixels.js').Box} Box */
/** @typedef {[number, number, number, number]} BoxTuple  x0, y0, x1, y1 */

/** 判斷顏色的名稱 → 函式（規格只寫名稱，才能存成資料、印出來看） */
export const COLOR_TESTS = Object.freeze({
  /** 牌面：彩度低、不太暗（變灰的牌也算） */
  face: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => chromaOf(r, g, b) <= 45 && lumaOf(r, g, b) >= 95,
  /** 很亮的白（文字、數字） */
  white: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => chromaOf(r, g, b) <= 50 && lumaOf(r, g, b) >= 190,
  /** 深色（圓底、放大圈的黑底） */
  dark: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => lumaOf(r, g, b) < 50,
  /** 紅（取消鈕） */
  red: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => r >= 170 && g < 100 && b < 100,
  /** 倒數圓的純紅（影片約 (230,0,3)）；蓋在上面的吃碰槓大字橘紅邊 (241,97,30) 不算 */
  timer: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => r >= 160 && g < 60 && b < 60,
  /** 亮色（白字、青色數字） */
  bright: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => lumaOf(r, g, b) >= 150,
  /** 吃碰槓喊聲的淡金字（奶油金；影片的橘色牌背藍色太少，不算） */
  gold: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => r >= 230 && g >= 190 && b >= 90 && b <= 225 && r - b >= 30,
  /** 亮起來的按鈕（橘） */
  orange: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => r >= 200 && g >= 70 && g < 175 && b < 90,
  /**
   * 提示列圓鈕的底：深色、亮起來的橘紅（約 240/80/8），或第一次可聽時的亮藍（約 8/120/232）。
   * 橘紅要比影片牌牆的橘（綠 104 以上）更紅；亮藍要比本沙盒的藍牌背（藍 168 以下）更亮。
   */
  disc: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => lumaOf(r, g, b) < 60
    || (r >= 190 && g < 100 && b < 100)
    || (r < 60 && b >= 200),
  /**
   * 提示列圓鈕字的上方：圓鈕上半是由上往下變暗的漸層，比下半亮——灰（亮度 130 以下、彩度低）、
   * 淡橘（亮起來的鈕，藍 60 以上；影片牌牆的橘藍色很少）或亮藍。影片牌牆末端的白色側面不算。
   */
  discTop: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => (chromaOf(r, g, b) <= 30 && lumaOf(r, g, b) < 130)
    || (r >= 230 && g >= 130 && g <= 215 && b >= 60 && b <= 160)
    || (r < 100 && b >= 200),
  /** 聽牌圓章的青綠 */
  teal: (/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => g >= 110 && b >= 100 && r < 110 && g - r >= 50,
});

/** @typedef {keyof typeof COLOR_TESTS} ColorName */

/**
 * @typedef {Object} Condition  框裡某種顏色的比例 ≥ min（或 ≤ max）
 * @property {ColorName} color
 * @property {BoxTuple} box
 * @property {number} [min]
 * @property {number} [max]
 */

/**
 * @typedef {Object} ElementSpec
 * @property {string} id        例如 hand.07、river.right.0.3、timer.left、button.pong
 * @property {string} kind      分類（tile、timer、pop、button、text……），統計用
 * @property {BoxTuple} box     比對的框（影片上的位置）
 * @property {Condition[]} present  全部成立才算出現
 * @property {{sx: number, dyMin: number, dyMax: number}} [search]  重播上找最像位置的範圍
 * @property {number} [nccMin]  細尺度（3×3 平均）至少多像才算同一個（預設 0.6）
 * @property {number} [coarseMin]  細尺度不夠像時，粗尺度（7×7 平均，只看大致形狀）至少多像也算（預設 0.68）
 * @property {number} [maxShift]  容許的偏移 px（預設 2）
 * @property {boolean} [level]  也比明暗（亮的牌 vs 變灰的牌）
 * @property {boolean} [presenceOnly]  只比有沒有出現（例如顏色本來就不同的牌背）
 */

/**
 * @typedef {Object} ElementResult
 * @property {string} id @property {string} kind
 * @property {boolean} video   影片上有沒有
 * @property {boolean} replay  重播上有沒有
 * @property {boolean} counted 有計分（至少一邊有）
 * @property {boolean} ok
 * @property {string} [reason]  missing（重播少了）、extra（重播多了）、unlike（不像）、shift（偏了）、level（明暗不同）
 * @property {number} [ncc] @property {number} [coarse] @property {number} [dx] @property {number} [dy]
 * @property {number} [levelVideo] @property {number} [levelReplay]
 */

/**
 * @typedef {Object} PreparedFrame
 * @property {RGBAImage} img
 * @property {{width: number, height: number, lum: Float32Array}} luma    細尺度（3×3 平均）
 * @property {{width: number, height: number, lum: Float32Array}} coarse  粗尺度（7×7 平均）
 */

/**
 * 同一張牌：細尺度 ≥ 0.6，或粗尺度 ≥ 0.68。
 * 校準（影片第一局 21 秒的整手牌，每格對每格）：同一張牌細尺度最低 0.55（自己畫的一條）、粗尺度最低 0.69；
 * 不同的牌細尺度最高 0.50（北對南）、粗尺度最高 0.66。
 */
export const NCC_MIN = 0.6;
export const COARSE_MIN = 0.68;

/** @param {RGBAImage} img @returns {PreparedFrame} */
export const prepareFrame = (img) => ({ img, luma: lumaImage(img, { blur: 1 }), coarse: lumaImage(img, { blur: 3 }) });

/** @param {BoxTuple} b @returns {Box} */
const boxOf = (b) => ({ x0: b[0], y0: b[1], x1: b[2], y1: b[3] });

/**
 * 框裡某種顏色的比例。
 * @param {RGBAImage} img @param {ColorName} color @param {BoxTuple} box
 */
export function shareOf(img, color, box) {
  const test = COLOR_TESTS[color];
  const b = clampBox(img, boxOf(box));
  const d = img.data;
  let n = 0;
  let hit = 0;
  for (let y = b.y0; y < b.y1; y++) {
    for (let x = b.x0, i = (y * img.width + b.x0) * 4; x < b.x1; x++, i += 4) {
      n++;
      if (test(d[i], d[i + 1], d[i + 2])) hit++;
    }
  }
  return n ? hit / n : 0;
}

/** @param {RGBAImage} img @param {ElementSpec} spec */
export function isPresent(img, spec) {
  return spec.present.every((c) => {
    const s = shareOf(img, c.color, c.box);
    return (c.min === undefined || s >= c.min) && (c.max === undefined || s <= c.max);
  });
}

/**
 * 牌面亮度：框裡牌面像素亮度的 90 百分位（亮的牌約 250，變灰約 145）。
 * @param {RGBAImage} img @param {BoxTuple} box
 */
export function faceLevel(img, box) {
  const b = clampBox(img, boxOf(box));
  const d = img.data;
  /** @type {number[]} */
  const lums = [];
  for (let y = b.y0; y < b.y1; y += 2) {
    for (let x = b.x0, i = (y * img.width + b.x0) * 4; x < b.x1; x += 2, i += 8) {
      if (COLOR_TESTS.face(d[i], d[i + 1], d[i + 2])) lums.push(lumaOf(d[i], d[i + 1], d[i + 2]));
    }
  }
  if (!lums.length) return 0;
  lums.sort((p, q) => p - q);
  return lums[Math.floor(lums.length * 0.9)];
}

/** 亮的牌與變灰的牌的分界 */
export const DIM_LEVEL = 200;

/**
 * 比對一個元素。
 * @param {PreparedFrame} video @param {PreparedFrame} replay @param {ElementSpec} spec
 * @returns {ElementResult}
 */
export function compareElement(video, replay, spec) {
  const v = isPresent(video.img, spec);
  const r = isPresent(replay.img, spec);
  /** @type {ElementResult} */
  const res = { id: spec.id, kind: spec.kind, video: v, replay: r, counted: v || r, ok: !v && !r };
  if (!v && !r) return res;
  if (v !== r) return { ...res, ok: false, reason: v ? 'missing' : 'extra' };
  if (spec.presenceOnly) return { ...res, ok: true };
  const search = spec.search ?? { sx: 4, dyMin: -4, dyMax: 4 };
  let m = bestShift(video.luma, replay.luma, boxOf(spec.box), search);
  const maxShift = spec.maxShift ?? 2;
  Object.assign(res, { ncc: round(m.ncc), dx: m.dx, dy: m.dy });
  if (m.ncc < (spec.nccMin ?? NCC_MIN)) {
    const c = bestShift(video.coarse, replay.coarse, boxOf(spec.box), search);
    Object.assign(res, { coarse: round(c.ncc) });
    if (c.ncc < (spec.coarseMin ?? COARSE_MIN)) return { ...res, ok: false, reason: 'unlike' };
    m = c;
    Object.assign(res, { dx: m.dx, dy: m.dy });
  }
  if (Math.abs(m.dx) > maxShift || Math.abs(m.dy) > maxShift) return { ...res, ok: false, reason: 'shift' };
  if (spec.level) {
    const lv = faceLevel(video.img, spec.box);
    const lr = faceLevel(replay.img, spec.box);
    Object.assign(res, { levelVideo: Math.round(lv), levelReplay: Math.round(lr) });
    if (lv >= DIM_LEVEL !== lr >= DIM_LEVEL) return { ...res, ok: false, reason: 'level' };
  }
  return { ...res, ok: true };
}

/**
 * @typedef {Object} FrameScore
 * @property {number} counted  計分的元素數
 * @property {number} passed
 * @property {number} score    passed / counted（沒有元素時為 1）
 * @property {ElementResult[]} items  計分的元素
 * @property {ElementResult[]} failures
 */

/**
 * 比對一整格。
 * @param {PreparedFrame} video @param {PreparedFrame} replay @param {readonly ElementSpec[]} specs
 * @returns {FrameScore}
 */
export function compareFrames(video, replay, specs) {
  const items = specs.map((s) => compareElement(video, replay, s)).filter((r) => r.counted);
  const failures = items.filter((r) => !r.ok);
  const passed = items.length - failures.length;
  return { counted: items.length, passed, score: items.length ? passed / items.length : 1, items, failures };
}

/** @param {number} v */
const round = (v) => Math.round(v * 1000) / 1000;
