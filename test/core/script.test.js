// @ts-check
/**
 * 劇本：影片第一局照抄錄的牌牆與時間軸走完，每一步、每個讀數、最後的牌與結算都要跟影片一樣。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandEngine } from '../../src/core/engine.js';
import { Match } from '../../src/core/match.js';
import { createRules } from '../../src/core/rules.js';
import { ScriptCursor, scriptMatchOptions, scriptSteps, cancelTimes } from '../../src/core/script.js';
import { VIDEO_HAND1 } from '../../src/core/scripts/video-hand1.js';
import { TILE_COUNT, kindOf, labelOf, parseKinds } from '../../src/core/tiles.js';

const labels = (/** @type {number[]} */ ids) => ids.map((id) => labelOf(kindOf(id))).join(' ');
const sortLabels = (/** @type {string} */ text) => parseKinds(text).sort((a, b) => a - b).map(labelOf).join(' ');

/**
 * 照劇本跑一局，記下每一批動作的時間、當下剩餘張數與摸到的牌。
 * @param {any} script
 */
function runScript(script) {
  const match = new Match({ rules: createRules(script.rules), seed: script.id, ...scriptMatchOptions(script) });
  const hand = match.startHand();
  const cursor = new ScriptCursor(script);
  /** @type {Array<{at:number, drawable:number}>} */
  const timeline = [{ at: script.dealAt, drawable: hand.drawable }];
  /** @type {Map<number, string>} 劇本步驟序號 → 那一步摸到的牌 */
  const drawn = new Map();
  hand.drainEvents();
  let guard = 0;
  while (hand.phase !== 'end') {
    if (++guard > 500) throw new Error('劇本跑不完');
    const requests = hand.pending();
    const resolved = cursor.resolve(requests, (seat) => hand.players[seat].drawn);
    for (const r of resolved) hand.submit(r.seat, r.action);
    const events = hand.drainEvents();
    const at = Math.max(...resolved.map((r) => r.at));
    timeline.push({ at, drawable: hand.drawable });
    for (const r of resolved) {
      if (r.step?.verb !== 'draw') continue;
      drawn.set(r.step.index, events.filter((e) => e.type === 'draw' && e.seat === r.seat).map((e) => labelOf(kindOf(/** @type {number} */ (e.tile)))).join(' '));
    }
  }
  return { match, hand, cursor, timeline, drawn };
}

test('劇本的牌牆剛好用掉 144 張，沒有靠亂數補位', () => {
  const { wallOrders } = scriptMatchOptions(VIDEO_HAND1);
  assert.equal(wallOrders[0].length, TILE_COUNT);
  assert.equal(new Set(wallOrders[0]).size, TILE_COUNT);
  const counted = VIDEO_HAND1.hands.reduce((n, h) => n + parseKinds(h).length, 0) + parseKinds(VIDEO_HAND1.draws).length + parseKinds(VIDEO_HAND1.back).length;
  assert.equal(counted, TILE_COUNT, '配牌、牌頭、牌尾合計要是 144 張');
});

test('劇本時間軸格式正確、時間不倒退；取消只出現在你身上', () => {
  const steps = scriptSteps(VIDEO_HAND1);
  assert.ok(steps.length > 50);
  assert.deepEqual(cancelTimes(VIDEO_HAND1, 0), [60.1, 69.7, 81.4]);
  assert.deepEqual(cancelTimes(VIDEO_HAND1, 1), []);
});

test('影片第一局：每次摸到的牌都跟抄錄的一樣', () => {
  const { drawn, cursor } = runScript(VIDEO_HAND1);
  assert.ok(cursor.done, '劇本要剛好走完');
  for (const step of scriptSteps(VIDEO_HAND1)) {
    if (step.verb !== 'draw') continue;
    assert.equal(drawn.get(step.index), step.arg, `${step.t}s 座位${step.seat} 摸到的牌`);
  }
});

test('影片第一局：上方剩餘張數在每個讀數時間都對', () => {
  const { timeline } = runScript(VIDEO_HAND1);
  for (const [t, value] of VIDEO_HAND1.counterAt) {
    const state = timeline.filter((s) => s.at <= t).pop();
    assert.equal(state?.drawable, value, `${t}s 的剩餘張數`);
  }
});

test('影片第一局：自摸 4 條，白板、自摸、花牌，莊家多 1 台；抽成 15% 實得 2,975', () => {
  const { hand, match } = runScript(VIDEO_HAND1);
  const e = VIDEO_HAND1.expect;
  const result = /** @type {import('../../src/core/contracts.js').HandResult} */ (hand.result);
  assert.equal(result.type, 'win');
  assert.equal(result.winner, e.winner);
  assert.equal(result.winType, e.winType);
  assert.equal(labelOf(kindOf(/** @type {number} */ (result.tile))), e.tile);
  assert.deepEqual(result.items.map((i) => [i.name, i.tai]), e.items);
  assert.equal(result.dealerTai, e.dealerTai);
  assert.deepEqual(result.deltas, e.deltas);
  assert.deepEqual(result.netDeltas, e.netDeltas);
  assert.equal(result.fee, 525);
  match.finishHand();
  assert.deepEqual(match.view().netScores, e.netDeltas);
  assert.deepEqual(VIDEO_HAND1.players.map((p, s) => p.coins + e.netDeltas[s]), e.coinsAfter);
});

test('影片第一局：四家最後的手牌、副露、花牌、牌河、聽牌與牌牆都跟全開看牌一樣', () => {
  const { hand } = runScript(VIDEO_HAND1);
  const e = VIDEO_HAND1.expect;
  const result = /** @type {import('../../src/core/contracts.js').HandResult} */ (hand.result);
  for (let seat = 0; seat < 4; seat++) {
    const r = result.revealed[seat];
    assert.equal(sortLabels(labels(r.hand)), sortLabels(e.hands[seat]), `座位${seat} 手牌`);
    const melds = r.melds.map((m) => (m.type === 'chow' ? `chow ${labels(m.tiles.slice().sort((a, b) => a - b))}` : `${m.type} ${labelOf(kindOf(m.tiles[0]))}`));
    assert.deepEqual(melds, e.melds[seat], `座位${seat} 副露`);
    assert.equal(labels(r.flowers.slice().sort((a, b) => a - b)), e.flowers[seat], `座位${seat} 花牌`);
    const river = hand.players[seat].discards.filter((d) => !d.claimed).map((d) => d.tile);
    assert.equal(labels(river), e.rivers[seat], `座位${seat} 牌河`);
    assert.equal(hand.players[seat].ready.declared, e.ready[seat], `座位${seat} 聽牌`);
  }
  assert.equal(hand.remaining, e.wall.remaining);
  assert.equal(hand.drawable, e.wall.drawable);
  assert.equal(hand.wall.head, e.wall.head);
  assert.equal(hand.wall.tail, e.wall.tail);
});

test('劇本與牌局對不上時立刻報錯（不會默默改打別張）', () => {
  const broken = { ...VIDEO_HAND1, steps: VIDEO_HAND1.steps.map((s) => (s[0] === 29.3 ? [29.3, 0, 'discard', 'E'] : s)) };
  assert.throws(() => runScript(broken), /不合法/);
  const skipped = { ...VIDEO_HAND1, steps: VIDEO_HAND1.steps.filter((s) => s[0] !== 44.8) };
  assert.throws(() => runScript(skipped), /劇本第 \d+ 步/);
});

test('固定門風、指定骰子、打牌後先等摸牌', () => {
  const rules = createRules();
  const engine = new HandEngine({ rules, dealer: 1, seed: 'opts', seatWinds: [2, 3, 0, 1], dice: [3, 3, 4], drawStep: true }).start();
  assert.deepEqual(engine.players.map((p) => p.wind), [2, 3, 0, 1]);
  const wall = engine.observe(-1).wall;
  assert.deepEqual(wall.dice, [3, 3, 4]);
  assert.equal(wall.breakSeat, 2);
  assert.equal(wall.breakStack, 10);
  // 莊家打一張沒人要的牌 → 停在等摸牌
  for (let guard = 0; guard < 40 && engine.phase !== 'draw' && engine.phase !== 'end'; guard++) {
    const [req] = engine.pending();
    if (req.kind === 'turn') engine.submit(req.seat, req.options.find((o) => o.type === 'discard') ?? req.options[0]);
    else engine.submit(req.seat, req.options.find((o) => o.type === 'pass') ?? req.options[0]);
  }
  assert.equal(engine.phase, 'draw');
  const [req] = engine.pending();
  assert.equal(req.kind, 'draw');
  const before = engine.drawable;
  assert.throws(() => engine.submit(req.seat, { type: 'pass' }), /只能摸牌/);
  engine.submit(req.seat, { type: 'draw' });
  assert.equal(engine.phase === 'turn' || engine.phase === 'end', true);
  assert.equal(engine.drawable < before, true);
  assert.throws(() => new HandEngine({ rules, seatWinds: [0, 0, 1, 2] }), /seatWinds/);
  assert.throws(() => new HandEngine({ rules, dice: [0, 1, 2] }), /dice/);
});
