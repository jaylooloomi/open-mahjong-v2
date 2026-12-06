// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../../src/view/layout.js';

test('手牌槽位與參考畫面一致：x = round(7 + 65.625 × i)，第 17 張在 1076', () => {
  assert.equal(L.WIDTH, 1150);
  assert.equal(L.HEIGHT, 720);
  assert.equal(L.handSlotX(0), 7);
  assert.equal(L.handSlotX(1), 73);
  assert.equal(L.handSlotX(8), 532);
  assert.equal(L.handSlotX(15), 991);
  assert.deepEqual(L.HAND_SLOT_X, Array.from({ length: 16 }, (_, i) => Math.round(7 + 65.625 * i)));
  assert.equal(L.HAND.extraX, 1076);
  assert.equal(L.HAND.top, 556);
  assert.equal(L.HAND.top + L.HAND.tileH, 669);
  // 相鄰兩張不重疊
  for (let i = 1; i < 16; i++) assert.ok(L.handSlotX(i) - L.handSlotX(i - 1) >= L.HAND.tileW);
  assert.ok(L.HAND.extraX - L.handSlotX(15) >= L.HAND.tileW);
});

test('暗手靠右排：副露 m 組時從第 3m 槽開始，不碰到副露', () => {
  for (let m = 0; m <= 5; m++) {
    const cap = L.bottomHandCapacity(m);
    assert.equal(cap, 16 - 3 * m);
    const xs = L.bottomHandXs(m, cap);
    assert.equal(xs.length, cap);
    if (cap > 0) assert.equal(xs[0], L.handSlotX(3 * m));
    if (m > 0 && cap > 0) {
      const lastMeldEnd = L.MELD.starts[m - 1] + 2 * L.MELD.pitch + L.MELD.tileW;
      assert.ok(xs[0] >= lastMeldEnd, `副露 ${m} 組時手牌與副露重疊`);
    }
  }
});

test('座位與畫面位置互換：下家在右、對家在上、上家在左；旁觀時座位 0 在下', () => {
  assert.equal(L.relativePosition(1, 0), L.POSITION.RIGHT);
  assert.equal(L.relativePosition(2, 0), L.POSITION.TOP);
  assert.equal(L.relativePosition(3, 0), L.POSITION.LEFT);
  assert.equal(L.relativePosition(0, 2), L.POSITION.TOP);
  for (let viewer = -1; viewer < 4; viewer++) {
    for (let seat = 0; seat < 4; seat++) {
      assert.equal(L.seatAtPosition(L.relativePosition(seat, viewer), viewer), seat);
    }
  }
  for (let seat = 0; seat < 4; seat++) assert.equal(L.relativePosition(seat, -1), seat);
});

test('等比縮放置中，fixedScale = 1 為原尺寸', () => {
  assert.deepEqual(L.letterbox(1150, 720), { scale: 1, width: 1150, height: 720, offsetX: 0, offsetY: 0 });
  const wide = L.letterbox(2300, 720);
  assert.equal(wide.scale, 1);
  assert.equal(wide.offsetX, 575);
  assert.equal(wide.offsetY, 0);
  const small = L.letterbox(575, 720);
  assert.equal(small.scale, 0.5);
  assert.equal(small.height, 360);
  assert.equal(small.offsetY, 180);
  const fixed = L.letterbox(800, 600, 1);
  assert.equal(fixed.width, 1150);
  assert.equal(fixed.offsetX, 0);
  assert.equal(L.letterbox(0, 500).scale, 0);
  assert.deepEqual(L.toLogical(287.5, 180, 575, 360), { x: 575, y: 360 });
});

test('牌河：兩排內照參考格線，下方第二排從花牌後開始', () => {
  const bottom = L.riverPositions(L.POSITION.BOTTOM, 12);
  assert.deepEqual(bottom[0], { x: 251, y: 441, row: 0 });
  assert.equal(bottom[9].x, 251 + 9 * 36);
  assert.deepEqual(bottom[10], { x: 251, y: 481, row: 1 });
  assert.equal(L.riverPositions(L.POSITION.BOTTOM, 12, 3)[10].x, 251 + 3 * 36);
  assert.deepEqual(L.riverPositions(L.POSITION.TOP, 3).map((p) => p.x), [721, 685, 649]);
  assert.deepEqual(L.riverPositions(L.POSITION.RIGHT, 1)[0], { x: 804, y: 317, row: 0 });
  assert.deepEqual(L.riverPositions(L.POSITION.LEFT, 1)[0], { x: 312, y: 317, row: 0 });
});

test('牌河超過兩排時壓縮間距，仍留在原本的區域', () => {
  for (let position = 0; position < 4; position++) {
    const g = L.RIVER_GRIDS[position];
    const lo = Math.min(g.x, g.x + (g.cols - 1) * g.dx);
    const hi = Math.max(g.x, g.x + (g.cols - 1) * g.dx);
    for (const count of [g.cols * 2 + 1, 24, 30]) {
      const spots = L.riverPositions(position, count);
      assert.equal(spots.length, count);
      for (const s of spots) {
        assert.ok(s.x >= lo - 1e-9 && s.x <= hi + 1e-9, `位置 ${position} 張數 ${count} 超出範圍：${s.x}`);
        assert.ok(s.row === 0 || s.row === 1);
      }
    }
  }
});

test('下方花牌不與第二排牌河重疊', () => {
  for (let flowers = 1; flowers <= 8; flowers++) {
    const spots = L.riverPositions(L.POSITION.BOTTOM, 20, flowers);
    const lastFlower = L.bottomFlowerRect(flowers - 1);
    const firstRow1 = spots.find((s) => s.row === 1);
    assert.ok(firstRow1 && firstRow1.x >= lastFlower.x + lastFlower.w, `花牌 ${flowers} 張時重疊`);
  }
});

test('對手牌架：上方由右往左（對家自己的左手邊在畫面右側），左右兩家越近越大', () => {
  assert.equal(L.rackSlot(L.POSITION.TOP, 16).x, 396);
  assert.equal(L.rackSlot(L.POSITION.TOP, 0).x, 396 + 24.75 * 16);
  assert.equal(L.rackSlot(L.POSITION.TOP, 17).x, 352);
  assert.ok(L.rackSlot(L.POSITION.LEFT, 16).scale > L.rackSlot(L.POSITION.LEFT, 0).scale);
  assert.ok(L.rackSlot(L.POSITION.RIGHT, 0).scale > L.rackSlot(L.POSITION.RIGHT, 16).scale);
});

test('對手花牌列不碰到牌河與牌架', () => {
  /** @param {{x:number,y:number,w:number,h:number}} a @param {{x:number,y:number,w:number,h:number}} b */
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const position of [L.POSITION.RIGHT, L.POSITION.TOP, L.POSITION.LEFT]) {
    const river = L.riverPositions(position, 14).map((p) => ({ x: p.x, y: p.y, w: L.RIVER.tileW, h: L.RIVER.tileH }));
    const rack = Array.from({ length: 18 }, (_, t) => L.rackSlot(position, Math.min(t, 17)));
    for (let i = 0; i < 8; i++) {
      const f = L.opponentFlowerRect(position, i);
      for (const r of river) assert.ok(!overlap(f, r), `位置 ${position} 第 ${i} 張花與牌河重疊`);
      for (const r of rack) assert.ok(!overlap(f, r), `位置 ${position} 第 ${i} 張花與牌架重疊`);
    }
  }
});
