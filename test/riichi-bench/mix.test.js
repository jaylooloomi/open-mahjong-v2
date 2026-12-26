import assert from 'node:assert/strict';
import test from 'node:test';
import { createBot } from '../../src/ai/riichi/bots.js';
import { Match } from '../../src/core/riichi/match.js';
import { createRules } from '../../src/core/riichi/rules.js';
import { KINDS, MixBot, kindOfDecision } from '../../scripts/riichi-lab/bench/teacher/mix.js';

test('混合打法：每次決定剛好屬於一類，只有指定的類別問老師', () => {
  const seen = new Set(), asked = [], basic = createBot('basic');
  const teacher = { decide: (obs, req) => { asked.push(kindOfDecision(obs, req)); return basic.decide(obs, req); }, reset() {}, faults: {} };
  const mix = new MixBot(teacher, ['near', 'call']), match = new Match({ rules: createRules(), seed: 'mix', startingDealer: 0 });
  for (let n = 0; n < 3 && !match.over; n++) {
    const hand = match.startHand();
    while (!hand.result) for (const { seat } of hand.pending()) {
      const req = hand.requestFor(seat);
      if (!req) continue;
      const obs = match.observe(seat), kind = kindOfDecision(obs, req), before = asked.length;
      assert.ok(KINDS.includes(kind)); seen.add(kind);
      hand.submit(seat, mix.decide(obs, req, match));
      assert.equal(asked.length - before, kind === 'near' || kind === 'call' ? 1 : 0);
    }
    match.finishHand();
  }
  for (const k of ['call', 'near', 'far']) assert.ok(seen.has(k), k);
  assert.throws(() => new MixBot(teacher, ['沒有']), RangeError);
});
