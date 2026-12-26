// 離聽牌還遠、場面平靜時的選牌：用 mortal 的選擇擬合「每種牌留著值多少」（條件式羅吉斯迴歸）。
//   node scripts/riichi-lab/bench/teacher/fit.js <最少向聽> <最多向聽> 檔案…
// 牌山編號 5 的倍數不拿來擬合，只用來檢驗。
import { readFileSync } from 'node:fs';
import { kindOf } from '../../../../src/core/tiles.js';
import { isRedFive } from '../../../../src/core/riichi/tiles.js';
import { ukeire } from '../../../../src/ai/riichi/efficiency.js';
import { readTable } from '../../../../src/ai/riichi/table.js';
import { standard } from '../../../../src/ai/riichi/value.js';
import { paiOf } from '../mjai.js';

const [, , lo, hi, ...files] = process.argv;
const NAMES = ['進張', '三元牌', '場風自風', '客風', '字牌剩2', '字牌剩1以下', '役牌對子', '客風對子', '一九', '二八', '三七', '四五六', '數牌對子', '數牌三張', '隔壁1', '隔壁2', '寶牌', '赤牌', '寶牌旁', '同色張數', '三元x巡', '風x巡', '客風x巡', '一九x巡', '現在安全'];
/** 丟掉 k 會失去什麼 */
function features(t, c, k, red, uke) {
  const f = new Float64Array(NAMES.length), n = t.counts[k], r = k % 9, turn = Math.min(12, t.turn) / 6;
  f[0] = uke / 10;
  if (k >= 27) {
    const mine = k >= 31 || k === t.roundWind || k === t.seatWind;
    if (n === 1) {
      f[k >= 31 ? 1 : mine ? 2 : 3] = 1; f[k >= 31 ? 20 : mine ? 21 : 22] = turn;
      if (t.left[k] === 2) f[4] = 1; if (t.left[k] <= 1) f[5] = 1;
    } else f[mine ? 6 : 7] = 1;
  } else {
    f[r === 0 || r === 8 ? 8 : r === 1 || r === 7 ? 9 : r === 2 || r === 6 ? 10 : 11] = 1;
    if (r === 0 || r === 8) f[23] = turn;
    if (n === 2) f[12] = 1; if (n >= 3) f[13] = 1;
    const at = (d) => (r + d >= 0 && r + d < 9 ? t.counts[k + d] : 0);
    f[14] = (at(1) > 0) + (at(-1) > 0); f[15] = (at(2) > 0) + (at(-2) > 0);
    for (const d of t.dora) if (d < 27 && d !== k && ((d / 9) | 0) === ((k / 9) | 0) && Math.abs(d - k) <= 2) f[18] = 1;
    let same = 0; for (let i = 0; i < 9; i++) same += t.counts[k - r + i]; f[19] = same / 5;
  }
  f[16] = t.dora.filter((d) => d === k).length; if (red) f[17] = 1;
  f[24] = t.threats.reduce((s, o) => s + o.risk[k], 0) * 10;
  for (let i = 1; i < f.length; i++) f[i] = -f[i]; // 丟掉＝失去，權重就是「留著的價值」
  return f;
}
const data = [];
for (const file of files) for (const line of readFileSync(file, 'utf8').split('\n')) {
  if (!line) continue;
  const r = JSON.parse(line);
  if (r.req.kind !== 'turn' || !/^[1-9ESWNPFC]/.test(r.theirs) || !r.tile) continue;
  const t = readTable(r.obs, r.req.seat);
  if (t.threats.some((o) => o.p >= 0.5)) continue;
  const c = Uint8Array.from(t.counts), opts = new Map();
  for (const o of r.req.options) if (o.type === 'discard' && !o.ready) { const k = kindOf(o.tile), red = isRedFive(o.tile); if (!opts.has(k) || opts.get(k).red) opts.set(k, { k, red, pai: paiOf(o.tile) }); }
  const cand = [];
  for (const o of opts.values()) { c[o.k]--; o.s = standard(c, t.need); c[o.k]++; cand.push(o); }
  const now = Math.min(...cand.map((o) => o.s));
  if (now < Number(lo) || now > Number(hi)) continue;
  const list = cand.filter((o) => o.s === now);
  for (const o of list) { c[o.k]--; o.f = features(t, c, o.k, o.red, ukeire(c, t.need, t.left, standard).count); c[o.k]++; }
  const norm = (p) => p.replace('r', ''), y = list.findIndex((o) => norm(o.pai) === norm(r.theirs)), ours = list.findIndex((o) => norm(o.pai) === norm(r.tile));
  data.push({ test: Number(r.at.split('/')[0]) % 5 === 0, list, y, ours, q: list.map((o) => r.q[o.pai] ?? r.q[norm(o.pai)]), top: r.q[r.theirs] });
}
const D = NAMES.length, train = data.filter((d) => !d.test && d.y >= 0), test = data.filter((d) => d.test), w = new Float64Array(D), m = new Float64Array(D), v = new Float64Array(D);
for (let it = 1; it <= 600; it++) {
  const g = new Float64Array(D);
  for (const d of train) {
    const z = d.list.map((o) => o.f.reduce((s, x, i) => s + x * w[i], 0)), mx = Math.max(...z), e = z.map((x) => Math.exp(x - mx)), sum = e.reduce((a, b) => a + b, 0);
    d.list.forEach((o, j) => { const p = (j === d.y ? 1 : 0) - e[j] / sum; for (let i = 0; i < D; i++) g[i] += p * o.f[i]; });
  }
  for (let i = 0; i < D; i++) { const x = g[i] / train.length - 1e-4 * w[i]; m[i] = 0.9 * m[i] + 0.1 * x; v[i] = 0.99 * v[i] + 0.01 * x * x; w[i] += 0.05 * (m[i] / (1 - 0.9 ** it)) / (Math.sqrt(v[i] / (1 - 0.99 ** it)) + 1e-8); }
}
const best = (d) => { let b = 0, bz = -1e9; d.list.forEach((o, j) => { const z = o.f.reduce((s, x, i) => s + x * w[i], 0); if (z > bz) { bz = z; b = j; } }); return b; };
const rate = (l, pick) => { let ok = 0, gap = 0; for (const d of l) { const j = pick(d); if (j === d.y) ok++; gap += d.top - (d.q[j] ?? d.top - 5); } return `符合 ${(100 * ok / l.length).toFixed(1)}%、平均落差 ${(gap / l.length).toFixed(3)}`; };
console.log(`${lo}～${hi} 向聽，擬合 ${train.length}、檢驗 ${test.length}（mortal 退向聽 ${test.filter((d) => d.y < 0).length}）`);
console.log('檢驗：現在', rate(test, (d) => d.ours), '｜擬合後', rate(test, best), '｜擬合組', rate(train, best));
console.log(NAMES.map((n, i) => `${n} ${w[i].toFixed(2)}`).join('、'));
