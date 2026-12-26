// @ts-check
/**
 * 離聽牌還遠時，一張牌留著值多少（單位：幾張進張）。
 * 分數是拿 mortal 在同樣局面的選擇擬合出來的，見 docs/bot-research.md；工具是 scripts/riichi-lab/bench/teacher/。
 */
/** @typedef {import('./table.js').Table} Table */

export const KEEP_NAMES = Object.freeze(['三元牌', '場風自風', '客風', '字牌剩2', '字牌剩1以下', '役牌對子', '客風對子', '一九', '二八', '三七', '四五六', '數牌對子', '數牌三張', '隔壁1', '隔壁2', '寶牌', '赤牌', '寶牌旁', '同色張數', '三元x巡', '風x巡', '客風x巡', '一九x巡']);

/** 丟掉 k 會失去哪些東西 @param {Pick<Table, 'counts'|'left'|'dora'|'roundWind'|'seatWind'|'turn'>} t @param {number} k @param {boolean} red @returns {Float64Array} */
export function keepFeatures(t, k, red) {
  const f = new Float64Array(KEEP_NAMES.length), n = t.counts[k], r = k % 9, turn = Math.min(12, t.turn) / 6;
  if (k >= 27) {
    const mine = k >= 31 || k === t.roundWind || k === t.seatWind;
    if (n > 1) f[mine ? 5 : 6] = 1;
    else {
      const i = k >= 31 ? 0 : mine ? 1 : 2;
      f[i] = 1; f[19 + i] = turn;
      if (t.left[k] === 2) f[3] = 1;
      if (t.left[k] <= 1) f[4] = 1;
    }
  } else {
    const at = (/** @type {number} */ d) => (r + d >= 0 && r + d < 9 && t.counts[k + d] ? 1 : 0);
    f[r === 0 || r === 8 ? 7 : r === 1 || r === 7 ? 8 : r === 2 || r === 6 ? 9 : 10] = 1;
    if (r === 0 || r === 8) f[22] = turn;
    if (n === 2) f[11] = 1;
    if (n >= 3) f[12] = 1;
    f[13] = at(1) + at(-1); f[14] = at(2) + at(-2);
    if (t.dora.some((d) => d < 27 && d !== k && ((d / 9) | 0) === ((k / 9) | 0) && Math.abs(d - k) <= 2)) f[17] = 1;
    for (let i = 0; i < 9; i++) f[18] += t.counts[k - r + i] / 5;
  }
  f[15] = t.dora.filter((d) => d === k).length;
  if (red) f[16] = 1;
  return f;
}

/** 擬合出來的分數，順序同 KEEP_NAMES。far：三向聽以上，單位是幾張進張；near：[1]、[2] 向聽，單位是這手牌價值的百分之幾 */
const FAR = Object.freeze([3.1, 1.5, -20.2, -4.6, -12.7, 25.6, 21.8, -16.4, 5.1, 8.5, 8.1, 13.8, 11.7, 10.5, 8.5, 19.9, 11.9, 1.9, 2.1, 8.2, 15.5, 29.4, 16.4]);
const NEAR = Object.freeze([
  Object.freeze([-8.2, -3.6, -8.9, 1.6, -0.3, 8, 6.9, -6.5, 2.9, 3.5, 5.7, -3.8, 3.2, 5.4, 3.8, 9, 6.6, 2.6, 0.9, 13, 12.9, 15.1, 9.5]),
  Object.freeze([-9.1, -6.1, -18.2, -2.5, -3.5, 10.7, 20.1, -13.6, 3.4, 7.8, 10.1, -0.3, 1.2, 5.4, 5.3, 13.2, 18.7, 0.7, 2.2, 18, 18.6, 24.9, 13.4]),
]);

/** 留著值多少 @param {Pick<Table, 'counts'|'left'|'dora'|'roundWind'|'seatWind'|'turn'>} t @param {number} k @param {boolean} red @param {number} s 打完幾向聽（1 以上） */
export function keepWorth(t, k, red, s) {
  const f = keepFeatures(t, k, red), w = NEAR[s - 1] ?? FAR;
  let sum = 0;
  for (let i = 0; i < f.length; i++) sum += f[i] * w[i];
  return sum;
}
