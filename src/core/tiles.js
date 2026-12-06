// @ts-check
/**
 * 牌的編碼（核心層與畫面層共用，不依賴 DOM）。
 *
 * 牌種 kind（0..41）
 *   0..8   一萬..九萬   1m..9m
 *   9..17  一筒..九筒   1p..9p
 *   18..26 一條..九條   1s..9s
 *   27..30 東 南 西 北   E S W N
 *   31..33 中 發 白     C F P
 *   34..37 春 夏 秋 冬   f1..f4
 *   38..41 梅 蘭 菊 竹   f5..f8
 *
 * 實體牌 id（0..143）
 *   一般牌 id = kind * 4 + copy（0..135），花牌 id = 136 + (kind - 34)。
 */

export const KIND_COUNT = 42;
export const NORMAL_KIND_COUNT = 34;
export const TILE_COUNT = 144;
export const FLOWER_ID_BASE = 136;

export const KIND = Object.freeze({
  EAST: 27, SOUTH: 28, WEST: 29, NORTH: 30,
  RED: 31, GREEN: 32, WHITE: 33,
  SPRING: 34, SUMMER: 35, AUTUMN: 36, WINTER: 37,
  PLUM: 38, ORCHID: 39, CHRYSANTHEMUM: 40, BAMBOO: 41,
});

const SUIT_LETTERS = ['m', 'p', 's'];
const HONOR_LETTERS = ['E', 'S', 'W', 'N', 'C', 'F', 'P'];
const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const SUIT_NAMES = ['萬', '筒', '條'];

/** 英數代號，例如 5m、E、C、f1。 */
export const LABELS = Object.freeze([
  ...SUIT_LETTERS.flatMap((suit) => Array.from({ length: 9 }, (_, i) => `${i + 1}${suit}`)),
  ...HONOR_LETTERS,
  'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8',
]);

/** 中文牌名，例如 五萬、東、春。 */
export const NAMES = Object.freeze([
  ...SUIT_NAMES.flatMap((suit) => NUMERALS.map((n) => n + suit)),
  '東', '南', '西', '北', '中', '發', '白',
  '春', '夏', '秋', '冬', '梅', '蘭', '菊', '竹',
]);

export const WIND_NAMES = Object.freeze(['東', '南', '西', '北']);

const LABEL_TO_KIND = new Map(LABELS.map((label, kind) => [label, kind]));

/** 實體牌 id 轉牌種（熱路徑，不做檢查）。 */
export const kindOf = (/** @type {number} */ id) => (id < FLOWER_ID_BASE ? id >> 2 : id - 102);

export function assertTileId(/** @type {unknown} */ id) {
  if (!Number.isInteger(id) || /** @type {number} */ (id) < 0 || /** @type {number} */ (id) >= TILE_COUNT) {
    throw new RangeError(`無效的牌 id：${String(id)}`);
  }
  return /** @type {number} */ (id);
}

export const isFlowerKind = (/** @type {number} */ k) => k >= 34;
export const isHonorKind = (/** @type {number} */ k) => k >= 27 && k < 34;
export const isSuitedKind = (/** @type {number} */ k) => k < 27;
export const isWindKind = (/** @type {number} */ k) => k >= 27 && k <= 30;
export const isDragonKind = (/** @type {number} */ k) => k >= 31 && k <= 33;
export const isTerminalKind = (/** @type {number} */ k) => k < 27 && (k % 9 === 0 || k % 9 === 8);
/** 0 萬、1 筒、2 條、3 字牌、4 花牌。 */
export const suitOf = (/** @type {number} */ k) => (k < 27 ? (k / 9) | 0 : k < 34 ? 3 : 4);
/** 數牌點數 1..9，其他回傳 0。 */
export const rankOf = (/** @type {number} */ k) => (k < 27 ? (k % 9) + 1 : 0);
export const labelOf = (/** @type {number} */ k) => LABELS[k];
export const nameOf = (/** @type {number} */ k) => NAMES[k];
export const tileLabel = (/** @type {number} */ id) => LABELS[kindOf(id)];
export const tileName = (/** @type {number} */ id) => NAMES[kindOf(id)];

export function kindFromLabel(/** @type {string} */ label) {
  const kind = LABEL_TO_KIND.get(label);
  if (kind === undefined) throw new SyntaxError(`無法辨識的牌代號：${label}`);
  return kind;
}

/** 門風 wind（0 東..3 北）對應的正花：春/梅、夏/蘭、秋/菊、冬/竹。 */
export const seatFlowerKinds = (/** @type {number} */ wind) => [34 + wind, 38 + wind];

/** 某牌種的所有實體牌 id。 */
export function idsOfKind(/** @type {number} */ kind) {
  if (kind >= 34) return [kind + 102];
  return [kind * 4, kind * 4 + 1, kind * 4 + 2, kind * 4 + 3];
}

export function compareTiles(/** @type {number} */ a, /** @type {number} */ b) {
  return kindOf(a) - kindOf(b) || a - b;
}

export function sortTiles(/** @type {Iterable<number>} */ ids) {
  return [...ids].sort(compareTiles);
}

/**
 * 解析簡寫，例如 "123m 456p 789s EE CCC f1"，回傳牌種陣列。
 * 數字後接 m/p/s；字牌用 E S W N C F P；花牌用 f1..f8。
 */
export function parseKinds(/** @type {string} */ text) {
  /** @type {number[]} */
  const kinds = [];
  for (const token of text.trim().split(/\s+/).filter(Boolean)) {
    /** @type {number[]} */
    let digits = [];
    for (let i = 0; i < token.length; i++) {
      const ch = token[i];
      if (ch >= '1' && ch <= '9') {
        digits.push(Number(ch));
        continue;
      }
      const suit = SUIT_LETTERS.indexOf(ch);
      if (suit >= 0) {
        if (!digits.length) throw new SyntaxError(`花色前缺少點數：${token}`);
        for (const d of digits) kinds.push(suit * 9 + d - 1);
        digits = [];
        continue;
      }
      if (ch === 'f') {
        const d = Number(token[i + 1]);
        if (!(d >= 1 && d <= 8)) throw new SyntaxError(`花牌代號錯誤：${token}`);
        kinds.push(33 + d);
        i++;
        continue;
      }
      const honor = HONOR_LETTERS.indexOf(ch);
      if (honor >= 0 && !digits.length) {
        kinds.push(27 + honor);
        continue;
      }
      throw new SyntaxError(`無法解析的牌：${token}`);
    }
    if (digits.length) throw new SyntaxError(`點數後缺少花色：${token}`);
  }
  return kinds;
}

/** 牌種陣列轉 34 格張數表（花牌忽略）。 */
export function countsOf(/** @type {Iterable<number>} */ kinds) {
  const counts = new Uint8Array(NORMAL_KIND_COUNT);
  for (const k of kinds) if (k < NORMAL_KIND_COUNT) counts[k]++;
  return counts;
}

/** 實體牌 id 陣列轉 34 格張數表。 */
export function countsOfIds(/** @type {Iterable<number>} */ ids) {
  const counts = new Uint8Array(NORMAL_KIND_COUNT);
  for (const id of ids) {
    const k = kindOf(id);
    if (k < NORMAL_KIND_COUNT) counts[k]++;
  }
  return counts;
}

/** 依牌種挑出未使用的實體 id（測試與牌牆堆疊用）。 */
export function allocateIds(/** @type {number[]} */ kinds, /** @type {Set<number>} */ used = new Set()) {
  return kinds.map((kind) => {
    const id = idsOfKind(kind).find((candidate) => !used.has(candidate));
    if (id === undefined) throw new RangeError(`牌種 ${LABELS[kind]} 已無可用實體牌`);
    used.add(id);
    return id;
  });
}

/** 張數表格式化為簡寫，供紀錄與除錯。 */
export function formatKinds(/** @type {Iterable<number>} */ kinds) {
  const sorted = [...kinds].sort((a, b) => a - b);
  /** @type {string[]} */
  const parts = [];
  for (let suit = 0; suit < 3; suit++) {
    const digits = sorted.filter((k) => suitOf(k) === suit).map((k) => rankOf(k)).join('');
    if (digits) parts.push(digits + SUIT_LETTERS[suit]);
  }
  const honors = sorted.filter((k) => isHonorKind(k)).map((k) => LABELS[k]).join('');
  if (honors) parts.push(honors);
  const flowers = sorted.filter((k) => isFlowerKind(k)).map((k) => LABELS[k]).join('');
  if (flowers) parts.push(flowers);
  return parts.join(' ');
}
