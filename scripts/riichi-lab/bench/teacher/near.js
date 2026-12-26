// 近聽牌、平靜時兩家選的牌不同在哪裡：進張、換牌後的好形、期望值名次。
//   node scripts/riichi-lab/bench/teacher/near.js 檔案… [--every 5] [--n 12]
import { readFileSync } from 'node:fs';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { ukeire } from '../../../../src/ai/riichi/efficiency.js';
import { readTable } from '../../../../src/ai/riichi/table.js';
import { standard } from '../../../../src/ai/riichi/value.js';
import { kindOf } from '../../../../src/core/tiles.js';
import { paiOf } from '../mjai.js';
import { kindOfDecision } from './mix.js';

const files = [], arg = { every: '5', n: '12' };
for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) arg[process.argv[i].slice(2)] = process.argv[++i]; else files.push(process.argv[i]);
const rows = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l, i) => l && i % Number(arg.every) === 0).map((l) => JSON.parse(l)));
const bot = createBot('standard'), G = {}, ex = [];
const add = (g, k, v) => { const o = (G[g] ??= {}); (o[k] ??= []).push(v); };
for (const r of rows) {
  if (r.req.kind !== 'turn' || !r.tile || !/^[1-9ESWNPFC]/.test(r.theirs) || kindOfDecision(r.obs, r.req) !== 'near') continue;
  const t = readTable(r.obs, r.req.seat), c = Uint8Array.from(t.counts), nm = (p) => p.replace('r', '');
  bot.trace = { table: null, rows: [], calls: [], stay: null }; bot.decide(r.obs, r.req);
  const list = bot.trace.rows, find = (p) => list.findIndex((x) => nm(paiOf(x.tile)) === nm(p)), a = find(r.tile), b = find(r.theirs);
  if (a < 0 || b < 0) continue;
  const g = `${list[a].shanten}向聽${t.me.melds.some((m) => m.kong !== 'concealed') ? '副露' : '門清'}`;
  add(g, '不同', a === b ? 0 : 1);
  if (a === b) continue;
  const look = (k) => { c[k]--; const s = standard(c, t.need), u = ukeire(c, t.need, t.left, standard); let better = 0; for (let x = 0; x < 34; x++) { if (!t.left[x] || c[x] >= 4) continue; c[x]++; if (standard(c, t.need) >= s) { let m = u.count; for (let d = 0; d < 34; d++) { if (!c[d] || d === x) continue; c[d]--; if (standard(c, t.need) === s) m = Math.max(m, ukeire(c, t.need, t.left, standard).count); c[d]++; } better += t.left[x] * Math.max(0, m - u.count); } c[x]--; } c[k]++; return { s, u: u.count, better: better / t.left.reduce((x, y) => x + y, 0) }; };
  const A = look(kindOf(list[a].tile)), B = look(kindOf(list[b].tile)), unit = Math.max(300, ...list.map((x) => x.worth));
  add(g, '落差', r.q[r.theirs] - (r.q[r.ours] ?? r.q[r.theirs] - 5)); add(g, '它向聽較大', B.s > A.s ? 1 : 0); add(g, '我們給它的名次', b + 1); add(g, '期望值少％', 100 * (list[a].ev - list[b].ev) / unit);
  if (B.s === A.s) { add(g, '進張差', B.u - A.u); add(g, '它進張較多', B.u > A.u ? 1 : 0); add(g, '它進張一樣', B.u === A.u ? 1 : 0); add(g, '它進張較少', B.u < A.u ? 1 : 0); add(g, '換牌好處差', B.better - A.better); add(g, '它換牌好處較多', B.better > A.better ? 1 : 0); add(g, '進張一樣時換牌較多', B.u === A.u ? (B.better > A.better ? 1 : 0) : NaN); }
  ex.push({ r, t, a: list[a], b: list[b], A, B, g });
}
const mean = (l) => { const x = l.filter(Number.isFinite); return x.reduce((p, q) => p + q, 0) / x.length; };
for (const [g, o] of Object.entries(G).sort()) console.log(`${g} ${o.不同.length} 次：${Object.entries(o).map(([k, l]) => `${k} ${mean(l).toFixed(2)}`).join('、')}`);
for (const { r, t, a, b, A, B, g } of ex.filter((x) => x.B.s === x.A.s).sort((x, y) => (y.r.q[y.r.theirs] - y.r.q[y.r.ours]) - (x.r.q[x.r.theirs] - x.r.q[x.r.ours])).filter((_, i, l) => i % Math.max(1, Math.floor(l.length / Number(arg.n))) === 0)) console.log(`${g} 第${t.turn}巡 ${t.ids.slice().sort((x, y) => x - y).map(paiOf).join(' ')} 副露 ${t.me.melds.map((m) => m.tiles.map(paiOf).join('')).join('/') || '無'} 寶牌 ${t.indicators.map(paiOf)}(指示) 場風${t.roundWind - 27} 自風${t.seatWind - 27}\n   我們 ${paiOf(a.tile)} ev${a.ev | 0} 進張${A.u} 換${A.better.toFixed(1)}｜它 ${paiOf(b.tile)} ev${b.ev | 0} 進張${B.u} 換${B.better.toFixed(1)}`);
