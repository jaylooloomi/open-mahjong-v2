// 證明走 mjai 介面和直接呼叫完全一樣：同一副牌山，逐步比每一個動作（牌名、手切摸切），每局比點數。
//   node scripts/riichi-lab/bench/verify.js basic 100 smoke      （打法 場數 種子；加第四個參數 majiang 就換成 majiang-ai 當對手）
import { pathToFileURL } from 'node:url';
import { createAgent, entrant } from './entrants.js';
import { kindOfPai, paiOf, possibleActions } from './mjai.js';
import { playMatch } from './play.js';

/** 吃的時候沒說用哪兩張，引擎會先用赤的，也就是 possible_actions 裡同一組的第一個 */
const used = (hand, req, a) => (a.type !== 'chow' ? '' : a.tiles ? a.tiles.map(paiOf) : possibleActions(hand, req).find((x) => x.type === 'chi' && Math.min(...[x.pai, ...x.consumed].map(kindOfPai)) === a.base).consumed);
const say = (hand, seat, req, a) => `${seat} ${a.type} ${a.tile === undefined ? '' : paiOf(a.tile) + (a.tile === hand.players[seat].drawn ? '_' : '') + (a.ready ? '*' : '')}${a.kind ?? ''}${a.base ?? ''}${used(hand, req, a)}`;

export function trace(make, seed) {
  const steps = [], agents = make();
  const match = playMatch({ agents, seed, onAction: (hand, seat, req, a) => steps.push(say(hand, seat, req, a)), onHand: (hand, r) => steps.push(`${r.type} ${r.deltas}`) });
  return { steps, points: match.points };
}

export function verify(kind, matches, seed, foe = kind) {
  if (kind === 'random') throw new RangeError('random 不能驗證：種子不會告訴外部程序，兩邊本來就不同');
  const wrap = Array.from({ length: 4 }, () => createAgent(entrant(`own:${kind}`)));
  let steps = 0;
  for (let i = 0; i < matches; i++) {
    const at = (x) => foe === 'majiang' && x !== i % 4;
    const a = trace(() => [0, 1, 2, 3].map((x) => (at(x) ? null : createAgent(entrant(kind)))), `${seed}/${i}`), b = trace(() => [0, 1, 2, 3].map((x) => (at(x) ? null : wrap[x])), `${seed}/${i}`);
    const bad = a.steps.findIndex((s, n) => s !== b.steps[n]);
    if (bad >= 0 || a.steps.length !== b.steps.length || a.points.join() !== b.points.join()) throw new Error(`第 ${i} 場第 ${bad} 步不同：${a.steps[bad]} / ${b.steps[bad]}；${JSON.stringify(wrap.map((w) => w.faults))}`);
    steps += a.steps.length;
  }
  const faults = wrap.map((w) => w.faults);
  return { matches, steps, faults, close: () => Promise.all(wrap.map((w) => w.close())) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , kind = 'basic', n = '100', seed = 'smoke', foe] = process.argv, { close, ...r } = verify(kind, Number(n), seed, foe);
  console.log(JSON.stringify({ kind, foe: foe ?? kind, 完全相同: true, ...r }));
  await close();
  process.exit(0);
}
