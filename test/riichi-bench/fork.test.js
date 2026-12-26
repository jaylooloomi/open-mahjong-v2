import assert from 'node:assert/strict';
import test from 'node:test';
import { copyMatch, measure, reshuffle } from '../../scripts/riichi-lab/bench/teacher/fork.js';
import { createBot } from '../../src/ai/riichi/bots.js';
import { Match } from '../../src/core/riichi/match.js';
import { createRules } from '../../src/core/riichi/rules.js';
import { Rng } from '../../src/core/rng.js';

/** 打到有人可以立直的那一刻 */
function atRiichi() {
  const match = new Match({ rules: createRules(), seed: 'fork-test', startingDealer: 0 }), bot = createBot('basic');
  for (;;) {
    const hand = match.startHand();
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat);
      if (!req) continue;
      const ready = req.options.find((o) => o.ready);
      if (ready) return { match, seat, tile: ready.tile };
      hand.submit(seat, bot.decide(match.observe(seat), req));
    }
    match.finishHand();
  }
}
const see = (m) => JSON.stringify({ wall: m.hand.wall, players: m.hand.players, phase: m.hand.phase, scores: m.scores, deposits: m.hand.deposits });

test('分叉：複製的牌局怎麼打都不影響原本的', () => {
  const { match, seat, tile } = atRiichi(), before = see(match), bots = [0, 1, 2, 3].map(() => createBot('basic'));
  const a = measure(match, bots, seat, tile, 2, 'x', ['R', 'S']);
  assert.equal(see(match), before);
  assert.deepEqual(measure(match, bots, seat, tile, 2, 'x', ['R', 'S']), a);
  assert.equal(a.R.late, 2);
  assert.equal(a.S.late, 0);
});

test('分叉：重洗只動還沒看到的牌', () => {
  const { match } = atRiichi(), copy = copyMatch(match), { head, tiles } = match.hand.wall;
  reshuffle(copy.hand, new Rng('y'));
  assert.deepEqual(copy.hand.wall.tiles.slice(0, head), tiles.slice(0, head));
  assert.deepEqual(copy.hand.doraIndicators, match.hand.doraIndicators);
  assert.deepEqual(copy.hand.players.map((p) => p.hand), match.hand.players.map((p) => p.hand));
  assert.deepEqual(copy.hand.wall.tiles.slice().sort((a, b) => a - b), tiles.slice().sort((a, b) => a - b));
  assert.notDeepEqual(copy.hand.wall.tiles, tiles);
});
