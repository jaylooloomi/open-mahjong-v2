import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HeuristicBot, RandomBot, createBot, unseenCounts } from '../../src/ai/bots.js';
import { HandEngine } from '../../src/core/engine.js';
import { createRules } from '../../src/core/rules.js';
import { kindFromLabel, kindOf } from '../../src/core/tiles.js';
import { checkInvariants, newHand } from '../core/helpers.js';

const k = (label) => kindFromLabel(label);

/** 用四個 Agent 打完一局；引擎 submit 會驗證合法性 */
function playHand(agents, seed) {
  const engine = new HandEngine({ rules: createRules(), dealer: 0, seed }).start();
  for (let step = 0; engine.phase !== 'end'; step++) {
    if (step > 2000) throw new Error('步數過多');
    const requests = engine.pending();
    const actions = requests.map((req) => agents[req.seat].decide({ ...engine.observe(req.seat), match: { roundWind: 0 } }, req));
    requests.forEach((req, i) => engine.submit(req.seat, actions[i]));
    checkInvariants(engine);
  }
  return engine.result;
}

test('電腦玩家永遠回傳合法動作（標準、基本、隨機各打 30 局）', () => {
  for (const kind of ['standard', 'basic', 'random']) {
    const agents = [0, 1, 2, 3].map((seat) => createBot(kind, { seed: `${kind}-${seat}` }));
    for (let n = 0; n < 30; n++) playHand(agents, `bots-${kind}-${n}`);
  }
});

test('標準電腦胡牌率明顯高於隨機出牌', () => {
  const count = (kind) => {
    const agents = [0, 1, 2, 3].map((seat) => createBot(kind, { seed: `${kind}-${seat}` }));
    let wins = 0;
    for (let n = 0; n < 40; n++) if (playHand(agents, `rate-${n}`).type === 'win') wins++;
    return wins;
  };
  const standard = count('standard');
  const random = count('random');
  assert.ok(standard > random + 10, `標準 ${standard} 局胡、隨機 ${random} 局胡`);
});

test('能胡就胡', () => {
  const engine = newHand({ dealer: 0, hands: ['1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p 5p 6p 9s'], draws: '9s' });
  const bot = new HeuristicBot();
  const req = engine.pending()[0];
  assert.deepEqual(bot.decide({ ...engine.observe(0), match: { roundWind: 0 } }, req), { type: 'tsumo' });
});

test('先丟孤張字牌，不拆搭子', () => {
  const engine = newHand({ dealer: 0, hands: ['1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p 6p 9s 9s'], draws: 'N' });
  const bot = new HeuristicBot();
  const action = bot.decide({ ...engine.observe(0), match: { roundWind: 0 } }, engine.pending()[0]);
  assert.equal(action.type, 'discard');
  assert.equal(kindOf(action.tile), k('N'));
});

test('看得到的牌會從剩餘張數扣掉', () => {
  const engine = newHand({ dealer: 0, hands: ['1m 1m 1m 2m 5m 6m 7m 8m 9m 1p 2p 3p 4p 6p 9s 9s'], draws: '1m' });
  const unseen = unseenCounts({ ...engine.observe(0), match: { roundWind: 0 } }, 0);
  assert.equal(unseen[k('1m')], 0);
  assert.equal(unseen[k('9s')], 2);
  assert.equal(unseen[k('E')], 4);
});

test('隨機電腦在吃碰回合大多放棄', () => {
  const bot = new RandomBot({ seed: 'r' });
  const req = { kind: 'claim', seat: 1, options: [{ type: 'pong' }, { type: 'pass' }], tile: 0, fromSeat: 0, forbiddenDiscards: [] };
  let passes = 0;
  for (let i = 0; i < 300; i++) if (bot.decide(null, req).type === 'pass') passes++;
  assert.ok(passes > 150);
  assert.throws(() => createBot('genius'), /未知的電腦等級/);
});
