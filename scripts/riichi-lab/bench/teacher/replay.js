// 用 record.js 記下的局面，重算不同參數的打法跟 mortal 有多像（不必重打）。
//   node scripts/riichi-lab/bench/teacher/replay.js 檔案… --every 4 --set danger=0.7 --set danger=0.7,push=0.2
import { readFileSync } from 'node:fs';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { readTable } from '../../../../src/ai/riichi/table.js';
import { nameOf } from './record.js';

const files = [], sets = [''];
let every = 1;
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a === '--set') sets.push(process.argv[++i]); else if (a === '--every') every = Number(process.argv[++i]); else files.push(a); }
const rows = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l, i) => l && i % every === 0).map((l) => JSON.parse(l)));
for (const r of rows) { const t = readTable(r.obs, r.req.seat); r.group = r.req.kind !== 'turn' ? '叫牌' : t.threats.some((o) => o.riichi) ? '有人立直' : t.threats.some((o) => o.open && o.p >= 0.25) ? '副露威脅' : '平靜'; }
for (const set of sets) {
  const style = Object.fromEntries(set.split(',').filter(Boolean).map((x) => { const [k, v] = x.split('='); return [k, v === 'true' ? true : v === 'false' ? false : Number(v)]; }));
  const bot = createBot('standard', { style }), g = {};
  for (const r of rows) { const o = g[r.group] ??= { n: 0, ok: 0, gap: 0 }, x = nameOf(bot.decide(r.obs, r.req), r.req); o.n++; if (x === r.theirs) o.ok++; o.gap += r.q[r.theirs] - (r.q[x] ?? r.q[r.theirs] - 5); }
  const all = Object.values(g).reduce((a, b) => ({ n: a.n + b.n, ok: a.ok + b.ok, gap: a.gap + b.gap }));
  console.log(`${(set || '現在').padEnd(24)} ${Object.entries({ 全部: all, ...g }).map(([k, o]) => `${k} ${(100 * o.ok / o.n).toFixed(1)}%/${(o.gap / o.n).toFixed(3)}`).join('　')}`);
}
