// 立直還是默聽：同一個局面兩種都打打看，量「實際差幾點」，跟我們的估計和 mortal 的評分比。
//
//   node scripts/riichi-lab/bench/teacher/fork.js --matches 200 --seed x --jobs 6 --times 8 --teacher 1 --foes standard --out output/riichi-dama/fork
//
// 四家都用 standard 打。每家每局第一次「門清聽牌、可以立直」時停下來，把還沒摸的牌重洗 times 次，每次都打三種（--arms RS 只打前兩種）：
//   R 立直；S 不立直，這一局都不再立直；W 這一巡不立直，之後照平常的打法。三種用同一副重洗的牌。
// 別家的手牌不變（跟他們打過的牌才合得起來）。這裡看得到全部的牌，只用來量結果，打法本身看不到。
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { HandEngine } from '../../../../src/core/riichi/engine.js';
import { Match } from '../../../../src/core/riichi/match.js';
import { doraIndex, uraIndex } from '../../../../src/core/riichi/wall.js';
import { Rng } from '../../../../src/core/rng.js';
import { kindOf } from '../../../../src/core/tiles.js';
import { OURS, makeWall, wallOrderOf } from '../../crosscheck.js';
import { entrant, EXT } from '../entrants.js';
import { ExternalBot } from '../external.js';
import { Feed, paiOf, possibleActions } from '../mjai.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** 複製輪到人打牌時的牌局；打複製的那份不會影響原本的 */
export function copyMatch(match) {
  const h = match.hand;
  if (h.phase !== 'turn' || h.window) throw new Error('只能在輪到人打牌時複製');
  const hand = Object.assign(Object.create(HandEngine.prototype), structuredClone({ ...h, rules: null, events: [] }), { rules: h.rules });
  return Object.assign(Object.create(Match.prototype), match, { hand });
}

/** 還沒看到的牌山重洗：翻開的寶牌指示牌不動 */
export function reshuffle(hand, rng) {
  const { tiles, head, tail } = hand.wall, fixed = new Set(Array.from({ length: hand.doraShown }, (_, n) => doraIndex(n)));
  // 嶺上牌被摸走後，指示牌的位置仍然從牌山原本的尾端算
  const at = [...new Set([...Array.from({ length: tail - head }, (_, i) => head + i), ...Array.from({ length: hand.doraShown }, (_, n) => uraIndex(n))])].filter((i) => !fixed.has(i) && i >= head && i < tail);
  const mixed = rng.shuffle(at.map((i) => tiles[i]));
  at.forEach((i, n) => { tiles[i] = mixed[n]; });
}

const quiet = (req) => ({ ...req, options: req.options.filter((o) => !o.ready) });

/** 從這裡打到這一局結束 @param {(req:any)=>any} [see] 測試座位看得到的選項 */
function finish(match, bots, seat, see = (r) => r) {
  const { hand } = match;
  while (!hand.result) for (const { seat: s } of hand.pending()) {
    const req = hand.requestFor(s);
    if (req) hand.submit(s, bots[s].decide(match.observe(s), s === seat ? see(req) : req));
  }
  return hand.result;
}

export function measure(match, bots, seat, tile, times, seed, arms = ['R', 'S', 'W']) {
  const out = Object.fromEntries(arms.map((a) => [a, { ev: [], win: 0, tsumo: 0, deal: 0, points: 0, lost: 0, late: 0 }]));
  for (let i = 0; i < times; i++) for (const arm of arms) {
    const m = copyMatch(match);
    reshuffle(m.hand, new Rng(`${seed}/${i}`));
    m.hand.submit(seat, { type: 'discard', tile, ...(arm === 'R' ? { ready: true } : {}) });
    const r = finish(m, bots, seat, arm === 'S' ? quiet : undefined), o = out[arm], d = r.deltas[seat];
    o.ev.push(d);
    if (r.wins.some((w) => w.seat === seat)) { o.win++; o.points += d; if (r.winType === 'tsumo') o.tsumo++; } else if (r.type === 'win' && r.loser === seat) { o.deal++; o.lost -= d; }
    if (m.hand.players[seat].ready.declared) o.late++;
  }
  return out;
}

class Teacher {
  constructor() {
    const e = entrant('mortal'), fill = (s) => s.replaceAll('{ext}', EXT).replaceAll('{bench}', join(HERE, '..'));
    this.bot = new ExternalBot({ name: 'mortal', command: fill(e.command), args: e.args.map((a) => (a.endsWith('mortal_bot.py') ? join(HERE, 'teacher_bot.py') : fill(a))), onFault: (f) => { throw new Error(`mortal 出錯：${f.detail}`); } });
  }
  ask(req, match) {
    const t = this.bot;
    t.feed ??= new Feed(req.seat);
    t.send(t.feed.take(match));
    return req.options.length > 1 ? t.ask(match.hand, req, possibleActions(match.hand, req)) : null;
  }
}

/** 打一場，回傳每個立直的局面 */
export function playForks({ seed, times, teachers = null, foes = 'standard', arms }) {
  const bots = [0, 1, 2, 3].map(() => createBot('standard')), others = [0, 1, 2, 3].map(() => createBot(foes)), match = new Match({ rules: OURS, seed, startingDealer: 0 }), out = [];
  for (const t of teachers ?? []) t.bot.reset();
  while (!match.over) {
    const hand = match.startHand({ wallOrder: wallOrderOf(makeWall(new Rng(`${seed}/wall-${match.handNumber + 1}`), null)) }), done = new Set();
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat);
      if (!req) continue;
      const obs = match.observe(seat), bot = bots[seat], can = req.kind === 'turn' && !done.has(seat) && req.options.some((o) => o.ready), reply = can ? teachers?.[seat].ask(req, match) : null; // mortal 很慢，只在要比的時候問
      let action;
      if (!can) action = bot.decide(obs, req);
      else {
        bot.trace = { table: null, rows: [], calls: [], stay: null };
        action = bot.decide(obs, req);
        const { rows, table: t } = bot.trace, top = rows[0];
        bot.trace = null;
        if (action.type === 'discard' && top?.shanten === 0 && req.options.some((o) => o.ready && o.tile === top.tile)) {
          done.add(seat);
          const h = { counts: t.counts, ids: t.ids, melds: t.me.melds }, ids = t.ids.filter((x) => x !== top.tile), c = Uint8Array.from(t.counts);
          c[kindOf(top.tile)]--;
          const v = bot.valueOf(t, { ...h, ids }).after(c, 0), table = [0, 1, 2, 3].map((x) => (x === seat ? bots[x] : others[x]));
          out.push({
            at: `${seed}/${match.handNumber}/${seat}`, seat, ours: top.riichi ? 'R' : 'S', tile: top.tile, rate: top.rate, est: v.riichi ? { R: v.riichi[t.turns], S: v.silent[t.turns] } : null,
            theirs: reply ? (reply.type === 'dahai' ? reply.pai : reply.type) : null, pai: paiOf(top.tile), q: reply?.q ?? null, real: measure(match, table, seat, top.tile, times, `${seed}/${match.handNumber}/${seat}`, arms), obs, req,
          });
        }
      }
      hand.submit(seat, action);
    }
    match.finishHand();
    if (match.handNumber > 200) throw new Error('這一場打不完');
  }
  return out;
}

async function worker() {
  const { seed, times, teacher, foes, out, arms } = JSON.parse(process.argv[3]), teachers = Number(teacher) ? [0, 1, 2, 3].map(() => new Teacher()) : null;
  writeFileSync(out, '');
  process.on('message', async (wall) => {
    if (wall === null) { await Promise.all((teachers ?? []).map((t) => t.bot.close())); process.disconnect(); process.exit(0); }
    for (const r of playForks({ seed: `${seed}/${wall}`, times: Number(times), teachers, foes, arms: arms.split('') })) appendFileSync(out, `${JSON.stringify(r)}\n`);
    process.send('done');
  });
  process.send('ready');
}

async function main() {
  const arg = { matches: '8', from: '0', seed: 'dama-smoke', jobs: '4', times: '8', teacher: '1', foes: 'standard', arms: 'RSW', out: 'output/riichi-dama/fork' };
  for (let i = 2; i < process.argv.length; i += 2) arg[process.argv[i].slice(2)] = process.argv[i + 1];
  mkdirSync(dirname(arg.out), { recursive: true });
  const todo = Array.from({ length: Number(arg.matches) }, (_, i) => Number(arg.from) + i);
  await Promise.all(Array.from({ length: Number(arg.jobs) }, (_, i) => new Promise((ok, bad) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker', JSON.stringify({ ...arg, out: `${arg.out}-${i}.jsonl` })]);
    child.on('message', () => child.send(todo.length ? todo.shift() : null));
    child.on('exit', (code) => (code ? bad(new Error(`子程序結束 ${code}`)) : ok()));
  })));
}
if (process.argv[2] === '--worker') await worker(); else if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
