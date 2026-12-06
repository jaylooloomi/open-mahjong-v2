// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURE_NAMES, FIXTURE_TITLES, buildFixture, defaultUi } from '../../src/view/fixtures.js';
import { kindOf } from '../../src/core/tiles.js';

test('每個局面都是合法的牌桌：每張牌只出現一次、牌牆張數與引擎算法一致', () => {
  for (const name of FIXTURE_NAMES) {
    const { observation: obs, ui } = buildFixture(name);
    assert.equal(obs.seats.length, 4, name);
    obs.seats.forEach((s, i) => assert.equal(s.seat, i, name));
    /** @type {number[]} */
    const ids = [];
    let out = 0;
    let kongs = 0;
    for (const s of obs.seats) {
      if (s.hand) ids.push(...s.hand);
      if (s.drawn != null) ids.push(s.drawn);
      ids.push(...s.flowers);
      for (const m of s.melds) {
        for (const id of m.tiles) if (id != null) ids.push(id);
        out += m.tiles.length;
        if (m.type === 'kong') kongs++;
      }
      const shown = s.discards.filter((d) => !d.claimed);
      ids.push(...shown.map((d) => d.tile));
      out += s.concealedCount + s.flowers.length + shown.length;
      // 暗手張數：16 − 3×副露，摸牌或吃碰後多 1 張
      const base = 16 - 3 * s.melds.length;
      assert.ok(s.concealedCount === base || s.concealedCount === base + 1, `${name} 座位 ${s.seat} 暗手 ${s.concealedCount}`);
      if (s.hand) assert.equal(s.hand.length + (s.drawn != null ? 1 : 0), s.concealedCount, name);
      // 被拿走的捨牌一定在某家的副露裡
      for (const d of s.discards.filter((x) => x.claimed)) {
        const owner = obs.seats.find((o) => o.melds.some((m) => m.claimedTile === d.tile && m.fromSeat === s.seat));
        assert.ok(owner, `${name}：座位 ${s.seat} 被拿走的牌 ${d.tile} 沒有出現在副露`);
      }
    }
    assert.equal(new Set(ids).size, ids.length, `${name} 有重複的牌`);
    for (const id of ids) assert.ok(Number.isInteger(id) && id >= 0 && id < 144);
    assert.equal(obs.wall.remaining, 144 - out, name);
    assert.equal(obs.wall.reserve, 16 + kongs, name);
    assert.equal(obs.wall.drawable, Math.max(0, obs.wall.remaining - obs.wall.reserve), name);
    // 觀看者看不到別人的暗手（局末全部公開）
    for (const s of obs.seats) {
      const visible = obs.viewer < 0 || obs.viewer === s.seat || obs.phase === 'end';
      assert.equal(s.hand !== null, visible, `${name} 座位 ${s.seat}`);
    }
    // 可點的牌一定是觀看者手上的牌
    const me = obs.viewer >= 0 ? obs.seats[obs.viewer] : null;
    const mine = new Set(me?.hand ? [...me.hand, ...(me.drawn != null ? [me.drawn] : [])] : []);
    for (const id of ui.selectableTiles) assert.ok(mine.has(id), `${name}：可點的牌 ${id} 不在手上`);
    assert.ok(FIXTURE_TITLES[name]);
  }
});

test('參考畫面局面：對家打東、自己有一對東可碰、剩 60 張、自己的花是春', () => {
  const { observation: obs, ui } = buildFixture('claim');
  assert.equal(obs.wall.drawable, 60);
  assert.equal(obs.seats[0].wind, 2, '門風西');
  assert.deepEqual(obs.lastDiscard && kindOf(obs.lastDiscard.tile), 27);
  assert.equal(obs.lastDiscard?.seat, 2);
  assert.equal(obs.seats[0].hand?.filter((id) => kindOf(id) === 27).length, 2);
  assert.deepEqual(obs.seats[0].flowers.map(kindOf), [34]);
  assert.equal(ui.promptMode, 'main');
  assert.equal(ui.buttons.pong, true);
  assert.equal(ui.timer?.seconds, 4);
});

test('不認得的局面名稱會丟錯；defaultUi 只覆寫指定的按鈕', () => {
  assert.throws(() => buildFixture('nope'), RangeError);
  const ui = defaultUi({ buttons: { pong: true } });
  assert.equal(ui.buttons.pong, true);
  assert.equal(ui.buttons.chow, false);
  assert.equal(ui.buttons.winLabel, '胡');
  assert.equal(ui.mode, 'rendered');
});

test('每次建立都是新的物件（預覽頁可以放心修改）', () => {
  const a = buildFixture('turn');
  const b = buildFixture('turn');
  assert.notEqual(a, b);
  assert.deepEqual(a, b);
  a.observation.seats[0].discards.push({ tile: 1, claimed: false, readyDeclared: false });
  assert.notDeepEqual(a, b);
});
