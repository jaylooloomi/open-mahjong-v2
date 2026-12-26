// 立直／默聽的統計。
//   node scripts/riichi-lab/bench/teacher/dama.js diff  旁聽檔…   我們和 mortal 在「能立直」時的選擇（record.js 的紀錄）
//   node scripts/riichi-lab/bench/teacher/dama.js real  分叉檔…   估計差多少、實際差多少（fork.js 的紀錄）；誤差以一場為單位
import { closeSync, openSync, readSync } from 'node:fs';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { waits } from '../../../../src/core/riichi/shape.js';
import { isYaochu } from '../../../../src/core/riichi/tiles.js';
import { kindOf } from '../../../../src/core/tiles.js';
import { paiOf } from '../mjai.js';

/** 一行一行讀：旁聽檔有幾百 MB；最後一行可能還沒寫完 */
export function* lines(file) {
  const fd = openSync(file, 'r'), buf = Buffer.alloc(1 << 22);
  let rest = Buffer.alloc(0);
  for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0;) {
    rest = Buffer.concat([rest, buf.subarray(0, n)]);
    for (let i; (i = rest.indexOf(10)) >= 0; rest = rest.subarray(i + 1)) if (i) yield rest.subarray(0, i).toString();
  }
  closeSync(fd);
}

/** 這個立直局面的特徵 */
export function spot(obs, req, tile, bot = createBot('standard')) {
  const t = bot.read(obs, req.seat), c = Uint8Array.from(t.counts), k = kindOf(tile);
  c[k]--;
  const w = waits(c, t.need), hv = bot.valueOf(t, { counts: t.counts, ids: t.ids.filter((x) => x !== tile), melds: t.me.melds }), river = new Set([...t.me.discards.map((d) => kindOf(d.tile)), k]);
  const live = w.reduce((s, x) => s + t.left[x], 0), silent = w.filter((x) => t.left[x]).map((x) => hv.points(c, x, false, false) && hv.points(c, x, false, false) - bot.style.winExtra);
  const v = hv.after(c, 0);
  return { t, waits: w, live, furiten: w.some((x) => river.has(x)), honor: w.every((x) => isYaochu(x)), ron: silent.length ? silent.reduce((a, b) => a + b, 0) / silent.length : 0, yaku: silent.length > 0 && silent.every((x) => x > 0), foe: t.threats.some((o) => o.riichi), dealer: t.seatWind === 27, est: v.riichi ? { R: v.riichi[t.turns], S: v.silent[t.turns] } : null, turn: t.turn, turns: t.turns };
}
const cut = (x, at, names) => names[at.findIndex((a) => x <= a) < 0 ? at.length : at.findIndex((a) => x <= a)];
export const GROUPS = {
  巡數: (s) => cut(s.turn, [5, 8, 11, 14], ['1～5', '6～8', '9～11', '12～14', '15～']),
  聽幾張: (s) => cut(s.live, [2, 4, 6], ['0～2', '3～4', '5～6', '7～']),
  默聽榮和: (s) => (s.furiten ? '振聽' : !s.yaku ? '沒役' : cut(s.ron, [2600, 5200, 7900], ['～2600', '～5200', '～7900', '滿貫～'])),
  別家立直: (s) => (s.foe ? '有' : '沒有'),
  莊家: (s) => (s.dealer ? '莊' : '閒'),
  剩幾巡: (s) => cut(s.turns, [2, 4, 7, 11], ['0～2', '3～4', '5～7', '8～11', '12～']),
};
const pad = (x, n) => String(x).padStart(n);

function diff(files) {
  const rows = [], bot = createBot('standard');
  let hands = new Set();
  for (const f of files) for (const l of lines(f)) {
    const r = JSON.parse(l);
    hands.add(`${r.at}/${r.hand}`);
    if (r.req.kind !== 'turn' || !r.req.options.some((o) => o.ready)) continue;
    const kinds = (x) => (x === 'reach' ? '立直' : /^[1-9ESWNPFC]/.test(x) ? '打牌' : '其他'), ready = r.req.options.filter((o) => o.ready).map((o) => paiOf(o.tile).slice(0, 2)), what = (x) => (kinds(x) === '打牌' ? (ready.includes(x.slice(0, 2)) ? '默聽' : '不聽') : kinds(x));
    const tile = r.tile && ready.includes(r.tile.slice(0, 2)) ? r.req.options.find((o) => o.ready && paiOf(o.tile) === r.tile)?.tile : r.req.options.find((o) => o.ready).tile;
    rows.push({ a: what(r.ours), b: what(r.theirs), gap: r.q[r.theirs] - (r.q[r.ours] ?? r.q[r.theirs] - 5), s: spot(r.obs, r.req, tile ?? r.req.options.find((o) => o.ready).tile, bot) });
  }
  console.log(`${hands.size} 局，可以立直的決定 ${rows.length} 次`);
  const table = {};
  for (const r of rows) { const o = table[`我們${r.a}、它${r.b}`] ??= { n: 0, gap: 0 }; o.n++; o.gap += r.gap; }
  for (const [k, o] of Object.entries(table).sort((a, b) => b[1].n - a[1].n)) console.log(`${k}  ${o.n} 次  平均評分差 ${(o.gap / o.n).toFixed(2)}`);
  for (const [name, f] of Object.entries(GROUPS)) {
    console.log(`\n${name}　　　　　次數　我們立直％　它立直％　它默聽％　它不聽％`);
    const g = {};
    for (const r of rows) (g[f(r.s)] ??= []).push(r);
    for (const [k, l] of Object.entries(g).sort()) { const p = (h) => pad((100 * l.filter(h).length / l.length).toFixed(0), 6); console.log(`${k.padEnd(8)} ${pad(l.length, 5)} ${p((r) => r.a === '立直')} ${p((r) => r.b === '立直')} ${p((r) => r.b === '默聽')} ${p((r) => r.b === '不聽')}`); }
  }
}

const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
/** 平均和標準誤；同一場的算一組 */
export function clustered(rows, f) {
  const m = mean(rows.map(f)), g = new Map();
  for (const r of rows) { const k = r.at.split('/').slice(0, 2).join('/'); g.set(k, (g.get(k) ?? 0) + f(r) - m); }
  return [m, Math.sqrt([...g.values()].reduce((s, x) => s + x * x, 0)) / rows.length];
}
export function loadForks(files) {
  const rows = [], bot = createBot('standard');
  for (const f of files) for (const l of lines(f)) {
    const r = JSON.parse(l), s = spot(r.obs, r.req, r.tile, bot);
    if (!r.est) continue;
    const e = (x) => mean(x.ev);
    rows.push({ ...r, s, guess: r.est.R - r.est.S, true: e(r.real.R) - e(r.real.S), them: !r.theirs ? null : r.theirs === 'reach' ? 'R' : r.theirs === r.pai ? 'S' : 'X', qgap: r.q ? (r.q.reach ?? NaN) - (r.q[r.pai] ?? NaN) : NaN, times: r.real.R.ev.length });
  }
  return rows;
}
function real(files) {
  const rows = loadForks(files), pm = ([m, e]) => `${pad(m.toFixed(0), 6)} ± ${pad(e.toFixed(0), 4)}`;
  const line = (name, l) => {
    if (!l.length) return;
    const n = l.reduce((a, r) => a + r.times, 0), pct = (arm, k) => (100 * l.reduce((a, r) => a + r.real[arm][k], 0) / n).toFixed(1);
    console.log(`${name.padEnd(12)} ${pad(l.length, 5)}  估計 ${pad(mean(l.map((r) => r.guess)).toFixed(0), 6)}  實際 ${pm(clustered(l, (r) => r.true))}  胡 ${pct('R', 'win')}/${pct('S', 'win')}  放槍 ${pct('R', 'deal')}/${pct('S', 'deal')}`);
  };
  console.log(`立直 − 默聽（點）；胡、放槍是 立直/默聽 ％　共 ${rows.length} 個局面`);
  line('全部', rows);
  for (const [k, t] of [['R', '它立直'], ['S', '它默聽'], ['X', '它打別張'], [null, '（沒問它）']]) for (const o of 'RS') line(`我們${o === 'R' ? '立直' : '默聽'}、${t}`, rows.filter((r) => r.ours === o && r.them === k));
  for (const [name, f] of Object.entries({ ...GROUPS, 估計差: (r) => cut(r, [-1000, -300, 0, 300, 700, 1200, 2000], ['a ～-1000', 'b ～-300', 'c ～0', 'd ～300', 'e ～700', 'f ～1200', 'g ～2000', 'h 2000～']) })) {
    console.log(`\n${name}`);
    const g = {};
    for (const r of rows) (g[name === '估計差' ? f(r.guess) : f(r.s)] ??= []).push(r);
    for (const k of Object.keys(g).sort()) line(k, g[k]);
  }
}
if (process.argv[1]?.endsWith('dama.js')) (process.argv[2] === 'diff' ? diff : real)(process.argv.slice(3));
