// 影子比對：我們的打法照常打，同一個局面也問 mortal 會怎麼做（不照它的打），全部記下來。
//
//   node scripts/riichi-lab/bench/teacher/record.js --b majiang --matches 400 --seed teach --jobs 4 --out output/teacher/majiang
//
// 每個子程序寫一個 .jsonl：一行一次決定，含觀察到的場面（obs、req），之後改參數可以直接重算，不必重打。
import { fork } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { createAgent, entrant, EXT } from '../entrants.js';
import { ExternalBot } from '../external.js';
import { Feed, paiOf, possibleActions } from '../mjai.js';
import { playMatch } from '../play.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** 我們的動作 → 跟 mortal 的 q 一樣的名字 */
export function nameOf(a, req) {
  switch (a.type) {
    case 'discard': return a.ready ? 'reach' : paiOf(a.tile);
    case 'tsumo': case 'ron': return 'hora';
    case 'abort': return 'ryukyoku';
    case 'pong': return 'pon';
    case 'kong': case 'concealedKong': case 'addedKong': return 'kan';
    case 'chow': { const d = Math.floor(req.tile / 4) - a.base; return ['chi_low', 'chi_mid', 'chi_high'][d]; }
    default: return 'none';
  }
}

/** 只問、不照著打 */
class Shadow {
  constructor(name, out) {
    const e = entrant('mortal'), fill = (s) => s.replaceAll('{ext}', EXT).replaceAll('{bench}', join(HERE, '..'));
    this.bot = createBot(name); this.out = out; this.rows = []; this.where = '';
    this.teacher = new ExternalBot({ name: 'mortal', command: fill(e.command), args: e.args.map((a) => (a.endsWith('mortal_bot.py') ? join(HERE, 'teacher_bot.py') : fill(a))), onFault: (f) => { throw new Error(`mortal 出錯：${f.detail}`); } });
  }
  reset() { this.teacher.reset(); }
  decide(obs, req, match) {
    const t = this.teacher, { hand } = match;
    const action = this.bot.decide(obs, req);
    t.feed ??= new Feed(req.seat);
    t.send(t.feed.take(match));
    if (req.options.length > 1) {
      const r = t.ask(hand, req, possibleActions(hand, req));
      if (r.q) this.rows.push({ at: this.where, hand: match.handNumber, seat: req.seat, ours: nameOf(action, req), tile: action.type === 'discard' ? paiOf(action.tile) : undefined, theirs: r.type === 'dahai' ? r.pai : Object.entries(r.q).filter(([k]) => k.startsWith(r.type.replace(/^(ankan|kakan|daiminkan)$/, 'kan'))).sort((a, b) => b[1] - a[1])[0]?.[0] ?? r.type, q: r.q, obs, req });
    }
    return action;
  }
  flush(delta) { for (const r of this.rows) appendFileSync(this.out, `${JSON.stringify({ ...r, delta })}\n`); this.rows = []; }
}

async function worker() {
  const { a, b, seed, out } = JSON.parse(process.argv[3]);
  const me = new Shadow(a, out), foes = [0, 1, 2].map(() => createAgent(entrant(b)));
  writeFileSync(out, '');
  process.on('message', async (job) => {
    if (job === null) { await Promise.all([me.teacher, ...foes].map((x) => x?.close?.())); process.disconnect(); process.exit(0); }
    const [wall, seat] = job;
    me.where = `${wall}/${seat}`;
    playMatch({ agents: [0, 1, 2, 3].map((x) => (x === seat ? me : foes[(x - seat + 3) % 4])), seed: `${seed}/${wall}`, onHand: (hand, result) => me.flush(result.deltas[seat]) });
    process.send('done');
  });
  process.send('ready');
}

async function main() {
  const arg = { a: 'standard', b: 'majiang', matches: '40', seed: 'teach', jobs: '4', out: 'output/teacher/x' };
  for (let i = 2; i < process.argv.length; i += 2) arg[process.argv[i].slice(2)] = process.argv[i + 1];
  mkdirSync(dirname(arg.out), { recursive: true });
  const todo = Array.from({ length: Number(arg.matches) }, (_, i) => [i >> 2, i & 3]);
  await Promise.all(Array.from({ length: Number(arg.jobs) }, (_, i) => new Promise((ok, bad) => {
    const child = fork(fileURLToPath(import.meta.url), ['--worker', JSON.stringify({ a: arg.a, b: arg.b, seed: arg.seed, out: `${arg.out}-${i}.jsonl` })]);
    child.on('message', () => child.send(todo.length ? todo.shift() : null));
    child.on('exit', (code) => (code ? bad(new Error(`子程序結束 ${code}`)) : ok()));
  })));
}
if (process.argv[2] === '--worker') await worker(); else if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
