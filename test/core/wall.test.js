import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandEngine } from '../../src/core/engine.js';
import { createRules } from '../../src/core/rules.js';
import { buildWall } from '../../src/core/wall.js';
import { TILE_COUNT, formatKinds, kindFromLabel, kindOf } from '../../src/core/tiles.js';

test('buildWall 產生 0..143 的排列，同種子結果相同', () => {
  const a = buildWall({ dealer: 2, hands: ['123m'], draws: 'E', seed: 'x' });
  assert.equal(a.length, TILE_COUNT);
  assert.equal(new Set(a).size, TILE_COUNT);
  assert.deepEqual(a, buildWall({ dealer: 2, hands: ['123m'], draws: 'E', seed: 'x' }));
  assert.notDeepEqual(a, buildWall({ dealer: 2, hands: ['123m'], draws: 'E', seed: 'y' }));
});

test('依劇本發牌：指定座位拿到指定的牌，莊家第一張摸到 draws 的第一張', () => {
  const hand = '1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p 5p 6p 9s';
  const wall = buildWall({ dealer: 1, hands: ['', hand], draws: 'N', seed: 'script' });
  const engine = new HandEngine({ rules: createRules({ flowerWins: false }), dealer: 1, wallOrder: wall }).start();
  const p = engine.players[1];
  assert.equal(formatKinds(p.hand.map(kindOf)), '123456789m 123456p 9s');
  // 莊家若配牌沒有花，第一張就是劇本的 N
  assert.equal(kindOf(p.drawn), kindFromLabel('N'));
});

test('劇本張數超過時丟錯', () => {
  assert.throws(() => buildWall({ hands: ['1m 1m 1m 1m 1m'] }), /已無可用/);
  assert.throws(() => buildWall({ hands: ['123m 456m 789m 123p 456p 789p'] }), /超過 16 張/);
  assert.throws(() => buildWall({ dealer: 5 }), /dealer/);
});
