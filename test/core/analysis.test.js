import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decompositions, effectiveTiles, isComplete, shanten, waitingKinds } from '../../src/core/analysis.js';
import { Rng } from '../../src/core/rng.js';
import { countsOf, formatKinds, kindFromLabel, parseKinds } from '../../src/core/tiles.js';

const c = (text) => countsOf(parseKinds(text));
const k = (label) => kindFromLabel(label);

test('parseKinds / formatKinds round trip', () => {
  assert.deepEqual(parseKinds('123m EE f1'), [0, 1, 2, 27, 27, 34]);
  assert.equal(formatKinds(parseKinds('321m 9p CC f8')), '123m 9p CC f8');
  assert.throws(() => parseKinds('12'), SyntaxError);
  assert.throws(() => parseKinds('1E'), SyntaxError);
});

test('17 張胡牌：5 組 + 1 對', () => {
  assert.equal(isComplete(c('123m 456m 789m 123p 456p 99s'), 5), true);
  assert.equal(isComplete(c('111m 222m 333m EEE CCC 99s'), 5), true);
  assert.equal(isComplete(c('123m 456m 789m 123p 456p 98s'), 5), false);
  assert.equal(isComplete(c('123m 456m 789m 123p 456p 9s'), 5), false, '張數不對');
});

test('有明牌時只看暗手', () => {
  assert.equal(isComplete(c('123m 99s'), 1), true);
  assert.equal(isComplete(c('99s'), 0), true);
  assert.equal(isComplete(c('9s 1m'), 0), false);
});

test('拆解列出所有可能', () => {
  const decs = decompositions(c('111m 222m 333m 456p 789p 55s'), 5);
  const kinds = decs.map((d) => d.sets.map((s) => s.type[0]).join(''));
  assert.ok(kinds.includes('tttss'), '三刻子');
  assert.ok(kinds.includes('sssss'), '三順子');
});

test('聽牌：雙面、中洞、單吊，並排除四張都在自己手上的牌', () => {
  assert.deepEqual(waitingKinds(c('123m 456m 789m 123p 99s 45s'), 5), [k('3s'), k('6s')]);
  assert.deepEqual(waitingKinds(c('123m 456m 789m 123p 99s 46s'), 5), [k('5s')]);
  assert.deepEqual(waitingKinds(c('123m 456m 789m 123p 456p E'), 5), [k('E')]);
  // 1111m 單吊 1m：四張都在手上不算聽
  const hand = c('1111m 456m 789m 123p 456p');
  assert.equal(hand.reduce((a, b) => a + b, 0), 16);
  assert.ok(!waitingKinds(hand, 5, hand).includes(k('1m')));
});

test('向聽數基本值', () => {
  assert.equal(shanten(c('123m 456m 789m 123p 456p 99s'), 5), -1);
  assert.equal(shanten(c('123m 456m 789m 123p 456p 9s'), 5), 0);
  assert.equal(shanten(c('123m 456m 789m 123p 99s 45s'), 5), 0);
  assert.equal(shanten(c('123m 456m 789m 123p 99s 4s 8s'), 5), 1);
  assert.equal(shanten(c('99s'), 0), -1);
  assert.equal(shanten(c('9s'), 0), 0);
});

/** 暴力法：16 張時聽牌 ⇔ 向聽 0；17 張時胡 ⇔ 向聽 -1 */
test('向聽數與胡牌判斷交叉驗證（隨機 3000 手）', () => {
  const rng = new Rng('shanten-check');
  for (let n = 0; n < 3000; n++) {
    const need = 1 + rng.int(5);
    const size = need * 3 + 1 + rng.int(2);
    // 偏向同花色，產生較多聽牌與胡牌型
    const suit = rng.int(3);
    const counts = new Uint8Array(34);
    let placed = 0;
    while (placed < size) {
      const kind = rng.int(10) < 7 ? suit * 9 + rng.int(9) : rng.int(34);
      if (counts[kind] >= 4) continue;
      counts[kind]++;
      placed++;
    }
    const s = shanten(counts, need);
    if (size === need * 3 + 2) {
      assert.equal(s === -1, isComplete(counts, need), `胡牌判斷不一致：${[...counts]}`);
    } else {
      const waits = waitingKinds(counts, need);
      if (waits.length) assert.equal(s, 0, `有聽張但向聽 ${s}`);
      if (s === 0) {
        // 向聽 0 但所有聽張都被自己用光是合法的特例
        const anyWait = [...Array(34).keys()].some((kind) => {
          const next = Uint8Array.from(counts);
          next[kind]++;
          return isComplete(next, need);
        });
        assert.ok(anyWait, `向聽 0 卻沒有任何牌能胡：${[...counts]}`);
      }
    }
  }
});

test('有效進張', () => {
  const result = effectiveTiles(c('123m 456m 789m 123p 99s 45s'), 5);
  assert.equal(result.shanten, 0);
  assert.deepEqual(result.kinds, [k('3s'), k('6s')]);
  assert.equal(result.count, 8);
});
