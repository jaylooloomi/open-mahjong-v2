// 讀 record.js 的紀錄，把兩家不同的決定分類。
//
//   node scripts/riichi-lab/bench/teacher/report.js output/teacher/majiang-*.jsonl [--show 類別 --n 5]
//
// 落差：mortal 給「它選的」和「我們選的」的評分差，愈大代表它愈確定我們錯；不是點數，只能互相比較。
import { readFileSync } from 'node:fs';
import { kindOf } from '../../../../src/core/tiles.js';
import { paiOf } from '../mjai.js';
import { shanten } from '../../../../src/core/riichi/shape.js';
import { readTable } from '../../../../src/ai/riichi/table.js';

const files = [], arg = { n: '5' };
for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith('--')) arg[process.argv[i].slice(2)] = process.argv[++i]; else files.push(process.argv[i]);
const rows = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));

const verb = (x) => (x.startsWith('chi') ? '吃' : { pon: '碰', kan: '槓', reach: '立直', hora: '和', ryukyoku: '流局', none: '不叫' }[x] ?? '打牌');
/** 打掉一種牌之後的向聽 */
function after(t, pai) {
  const id = t.ids.find((x) => paiOf(x) === pai) ?? t.ids.find((x) => paiOf(x).slice(0, 2) === pai.slice(0, 2));
  const c = Uint8Array.from(t.counts); c[kindOf(id)]--;
  return { s: shanten(c, t.need), k: kindOf(id), c };
}
function classify(r) {
  const t = readTable(r.obs, r.req.seat), riichi = t.threats.some((o) => o.riichi), open = t.threats.some((o) => o.open && o.p >= 0.25), press = riichi ? '有人立直' : open ? '有人副露可能聽牌' : '平靜';
  const a = verb(r.ours), b = verb(r.theirs), d = { t, press, kind: '', extra: '' };
  if (r.req.kind !== 'turn') return { ...d, kind: `叫牌：我們${a}、它${b}` };
  if (a !== '打牌' || b !== '打牌') return { ...d, kind: `自己這巡：我們${a}、它${b}` };
  const x = after(t, r.ours), y = after(t, r.theirs), risk = (k) => t.threats.reduce((s, o) => s + o.p * o.risk[k], 0), dr = risk(x.k) - risk(y.k);
  d.x = x; d.y = y;
  const way = x.k === y.k ? '只差赤牌' : y.s > x.s ? '它退向聽' : y.s < x.s ? '我們退向聽' : dr > 0.01 ? '向聽一樣，它選較安全的' : dr < -0.01 ? '向聽一樣，它選較危險的' : '向聽一樣，危險差不多';
  return { ...d, kind: `打牌：${way}`, extra: `${Math.min(x.s, y.s)}向聽` };
}
const groups = new Map(), base = new Map(), totals = { 決定: rows.length, 不同: 0, 落差合計: 0 };
for (const r of rows) {
  const key = `${verb(r.theirs)}|${r.req.kind}`; base.set(key, (base.get(key) ?? 0) + 1);
  if (r.ours === r.theirs) continue;
  const gap = r.q[r.theirs] - (r.q[r.ours] ?? NaN), c = classify(r), k = `${c.kind}｜${c.press}`;
  if (!Number.isFinite(gap)) { totals.沒有評分 = (totals.沒有評分 ?? 0) + 1; continue; }
  totals.不同++; totals.落差合計 += gap;
  const g = groups.get(k) ?? { n: 0, gap: 0, ex: [], sub: {} };
  g.n++; g.gap += gap; g.ex.push({ gap, r, c }); if (c.extra) g.sub[c.extra] = +((g.sub[c.extra] ?? 0) + gap).toFixed(0);
  groups.set(k, g);
}
console.log(JSON.stringify(totals), '各種決定（它選的）', JSON.stringify(Object.fromEntries(base)));
for (const [k, g] of [...groups].sort((a, b) => b[1].gap - a[1].gap).slice(0, 30)) console.log(`${(100 * g.gap / totals.落差合計).toFixed(1).padStart(5)}%  次數 ${String(g.n).padStart(5)}  平均落差 ${(g.gap / g.n).toFixed(2)}  ${k}  ${Object.keys(g.sub).length ? JSON.stringify(g.sub) : ''}`);
if (arg.show) for (const { gap, r, c } of (groups.get(arg.show)?.ex ?? []).sort((a, b) => b.gap - a.gap).filter((_, i, l) => i % Math.max(1, Math.floor(l.length / Number(arg.n))) === 0).slice(0, Number(arg.n))) {
  const { t } = c;
  console.log(`\n${r.at} 第${r.hand}局 第${t.turn}巡 落差${gap.toFixed(2)} 手牌 ${t.ids.slice().sort((x, y) => x - y).map(paiOf).join(' ')} 副露${t.me.melds.length} 寶牌指示 ${t.indicators.map(paiOf)} 向聽${shanten(t.counts, t.need)} ${r.req.kind !== 'turn' && r.req.tile !== undefined ? `別人打 ${paiOf(r.req.tile)}` : ''}\n  我們 ${r.ours}${r.ours === 'reach' ? `(${r.tile})` : ''}　它 ${r.theirs}　對手 ${t.threats.map((o) => `${o.riichi ? '立直' : o.open ? '副露' : '門清'}${o.p.toFixed(2)}`).join('、')} 點數 ${t.all} 自己${t.seat}\n  q ${JSON.stringify(Object.fromEntries(Object.entries(r.q).sort((x, y) => y[1] - x[1]).slice(0, 5)))}`);
}
