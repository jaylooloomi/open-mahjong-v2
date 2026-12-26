// 離聽牌還遠、場面平靜時的選牌：用 mortal 的選擇擬合「每種牌留著值多少」（條件式羅吉斯迴歸）。
//   node scripts/riichi-lab/bench/teacher/fit.js <最少向聽> <最多向聽> 檔案… [--ev]
// --ev：近聽牌時用，把進張換成我們算的期望值（跟最好的差多少，單位是最高價值的一成）。
// 牌山編號 5 的倍數不拿來擬合，只用來檢驗。
import { readFileSync } from 'node:fs';
import { kindOf } from '../../../../src/core/tiles.js';
import { isRedFive } from '../../../../src/core/riichi/tiles.js';
import { ukeire } from '../../../../src/ai/riichi/efficiency.js';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { KEEP_NAMES, keepFeatures } from '../../../../src/ai/riichi/keep.js';
import { readTable } from '../../../../src/ai/riichi/table.js';
import { standard } from '../../../../src/ai/riichi/value.js';
import { paiOf } from '../mjai.js';

const near = process.argv.includes('--ev'), every = near ? 3 : 1, [, , lo, hi, ...files] = process.argv.filter((x) => x !== '--ev');
const bot = createBot('standard');
const NAMES = [near ? '期望值' : '進張', ...KEEP_NAMES];
/** 丟掉＝失去，所以權重就是「留著的價值」 */
const features = (t, k, red, uke) => Float64Array.from([uke / 10, ...keepFeatures(t, k, red).map((x) => -x)]);
let count = 0;
const data = [];
for (const file of files) for (const line of readFileSync(file, 'utf8').split('\n')) {
  if (!line || (near && ++count % every)) continue;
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
  if (near) {
    bot.trace = { table: null, rows: [], calls: [], stay: null }; bot.decide(r.obs, r.req);
    const ev = new Map(bot.trace.rows.map((x) => [x.kind, x])), top = Math.max(...bot.trace.rows.map((x) => x.ev)), unit = Math.max(300, ...bot.trace.rows.map((x) => x.worth));
    if (!ev.size) continue;
    for (const o of list) o.f = Float64Array.from([10 * (ev.get(o.k).ev - top) / unit, ...keepFeatures(t, o.k, o.red).map((x) => -x)]);
  } else for (const o of list) { c[o.k]--; o.f = features(t, o.k, o.red, ukeire(c, t.need, t.left, standard).count); c[o.k]++; }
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
console.log('換算成幾張進張：', JSON.stringify([...w].slice(1).map((x) => +(10 * x / w[0]).toFixed(1))));
