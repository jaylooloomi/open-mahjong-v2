// @ts-check
/**
 * 可重現的亂數產生器（cyrb128 雜湊 + sfc32）。同一個種子在 Node 與瀏覽器得到相同序列。
 */

/** @param {string} str */
function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export class Rng {
  /** @param {string|number} seed */
  constructor(seed) {
    this.seed = String(seed);
    let [a, b, c, d] = cyrb128(this.seed);
    this.next = () => {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      let t = (a + b) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      d = (d + 1) | 0;
      t = (t + d) | 0;
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
    for (let i = 0; i < 12; i++) this.next();
  }

  /** 0 <= n < max 的整數 */
  int(/** @type {number} */ max) {
    return Math.floor(this.next() * max);
  }

  /** 原地洗牌（Fisher–Yates）並回傳同一陣列 */
  shuffle(/** @type {any[]} */ items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }

  /** @template T @param {T[]} items @returns {T} */
  pick(items) {
    return items[this.int(items.length)];
  }

  /** 由目前種子衍生獨立子序列 */
  fork(/** @type {string|number} */ label) {
    return new Rng(`${this.seed}/${label}`);
  }
}
