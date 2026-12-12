import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HeuristicBot } from '../../src/ai/bots.js';
import { forkHand, playOut } from '../../src/ai/rollout.js';
import { HandEngine } from '../../src/core/engine.js';
import { Rng } from '../../src/core/rng.js';
import { createRules } from '../../src/core/rules.js';

/** 看四家手牌的觀察 */
function peekObs(engine, seat) {
  const obs = engine.observe(seat);
  const open = engine.observe(-1);
  obs.seats.forEach((s, i) => { s.hand = open.seats[i].hand; s.drawn = open.seats[i].drawn; s.melds = open.seats[i].melds; });
  return { ...obs, match: { roundWind: 0 } };
}

/** 打到第 n 次輪到座位 0 打牌 */
function midHand(seed, n) {
  const engine = new HandEngine({ rules: createRules(), dealer: 0, seed }).start();
  const bots = [0, 1, 2, 3].map((s) => new HeuristicBot({ seed: `m${s}` }));
  let turns = 0;
  while (engine.phase !== 'end') {
    const requests = engine.pending();
    if (requests.length === 1 && requests[0].kind === 'turn' && requests[0].seat === 0 && ++turns === n) return engine;
    const actions = requests.map((req) => bots[req.seat].decide(peekObs(engine, req.seat), req));
    requests.forEach((req, i) => engine.submit(req.seat, actions[i]));
  }
  return null;
}

test('模擬：複製的這一局只重洗牌牆，四家手牌不變，原本那一局完全不受影響', () => {
  const engine = /** @type {HandEngine} */ (midHand('fork', 4));
  const before = JSON.stringify(engine.observe(-1));
  const wallBefore = engine.wall.tiles.slice();
  const copy = forkHand(engine, new Rng('x'));
  assert.deepEqual(copy.players.map((p) => p.hand), engine.players.map((p) => p.hand));
  const { head, tail } = engine.wall;
  assert.deepEqual(copy.wall.tiles.slice(0, head), wallBefore.slice(0, head), '摸過的不動');
  assert.deepEqual([...copy.wall.tiles.slice(head, tail)].sort((a, b) => a - b), [...wallBefore.slice(head, tail)].sort((a, b) => a - b), '還沒摸的是同一批牌');
  assert.notDeepEqual(copy.wall.tiles.slice(head, tail), wallBefore.slice(head, tail), '順序重洗');
  const deltas = playOut(copy);
  assert.equal(deltas.reduce((a, b) => a + b, 0), 0, '輸贏總和為 0');
  assert.equal(copy.phase, 'end');
  assert.equal(JSON.stringify(engine.observe(-1)), before, '原本那一局沒被動到');
  assert.deepEqual(engine.wall.tiles, wallBefore);
});

test('模擬：給了 fork 的電腦照樣回傳合法的打牌，而且同樣的局面結果可重現', () => {
  for (const n of [3, 6, 9]) {
    const engine = midHand(`sim-${n}`, n);
    if (!engine) continue;
    const req = engine.pending()[0];
    const context = { fork: (/** @type {Rng} */ rng) => forkHand(engine, rng) };
    const pick = (/** @type {string} */ seed) => new HeuristicBot({ seed, tactics: { simulate: 4, simShanten: 8 } }).decide(peekObs(engine, 0), req, context);
    const action = pick('same');
    assert.ok(req.options.some((o) => JSON.stringify(o) === JSON.stringify(action)), `合法：${JSON.stringify(action)}`);
    assert.deepEqual(pick('same'), action, '同種子同結果');
  }
});
