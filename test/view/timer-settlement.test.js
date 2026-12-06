// @ts-check
/** 倒數圓盤不蓋牌河；結算面板的莊家台與付款說明。 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFixture } from '../../src/view/fixtures.js';
import * as L from '../../src/view/layout.js';
import { buildScene, groundTruth, settlementSummary } from '../../src/view/scene.js';

/**
 * 圓與矩形是否相交
 * @param {number} cx @param {number} cy @param {number} r
 * @param {number} x @param {number} y @param {number} w @param {number} h
 */
function circleHitsRect(cx, cy, r, x, y, w, h) {
  const nx = Math.max(x, Math.min(cx, x + w));
  const ny = Math.max(y, Math.min(cy, y + h));
  return (nx - cx) ** 2 + (ny - cy) ** 2 < r * r;
}

test('牌河再長都不會被中央的倒數圓盤（含指向別家的箭頭）蓋住', () => {
  const [cx, cy] = L.TIMER.center;
  const r = L.TIMER.size / 2 + 6;
  for (let position = 0; position < 4; position++) {
    for (let count = 1; count <= 30; count++) {
      for (const flowers of position === 0 ? [0, 2, 4, 8] : [0]) {
        const g = L.RIVER_GRIDS[position];
        for (const p of L.riverPositions(position, count, flowers)) {
          assert.ok(!circleHitsRect(cx, cy, r, p.x, p.y, g.w, g.h), `位置 ${position}、${count} 張、花 ${flowers}：(${p.x}, ${p.y}) 被倒數蓋住`);
        }
      }
    }
  }
});

test('最後三秒倒數變紅、外緣一圈紅光一秒脹一次，紅光不超出安全半徑', () => {
  const base = buildFixture('turn');
  /** @param {number} seconds */
  const at = (seconds) => buildScene({ ...base, ui: { ...base.ui, timer: { seat: 0, seconds } } });
  const glowOf = (/** @type {ReturnType<typeof at>} */ scene) => scene.items.find((i) => i.type === 'circle' && i.fill?.kind === 'radial' && i.fill.stops?.[0]?.[1] === 'rgba(255,90,90,0.8)');
  assert.equal(glowOf(at(8)), undefined);
  const g3 = glowOf(at(3));
  const g2 = glowOf(at(2));
  assert.ok(g3 && g2);
  assert.notEqual(g3.r, g2.r, '一秒脹一次');
  for (const g of [g3, g2]) assert.ok(g.r <= L.TIMER.size / 2 + 6);
  assert.ok(at(3).items.some((i) => i.type === 'arc' && i.stroke === '#ff6b6b'));
});

test('長牌河局面：倒數在中央，指向正在倒數的那家，且不壓到任何一張牌', () => {
  const frame = buildFixture('longRivers');
  const scene = buildScene(frame);
  const truth = groundTruth(scene);
  const timer = truth.find((t) => t.type === 'timer');
  assert.ok(timer);
  const [x, y, w, h] = timer.bounds;
  assert.deepEqual([x + w / 2, y + h / 2], [...L.TIMER.center]);
  const arrow = scene.items.find((i) => i.type === 'triangle' && i.dir === 'right');
  assert.ok(arrow, '倒數的是右邊那家，應有向右的箭頭');
  for (const t of truth.filter((g) => g.type === 'tile' && g.area === 'river')) {
    const [tx, ty, tw, th] = t.bounds;
    assert.ok(!circleHitsRect(L.TIMER.center[0], L.TIMER.center[1], L.TIMER.size / 2, tx, ty, tw, th), `座位 ${t.seat} 第 ${t.index} 張被蓋住`);
  }
});

const match = /** @type {import('../../src/core/contracts.js').MatchView} */ (/** @type {unknown} */ ({ names: ['甲', '乙', '丙', '丁'], base: 500, perTai: 200 }));
/** @param {Partial<import('../../src/core/contracts.js').HandResult>} r */
const result = (r) => /** @type {import('../../src/core/contracts.js').HandResult} */ ({
  type: 'win', winType: 'tsumo', loser: null, tile: 0, items: [{ name: '自摸', tai: 1 }, { name: '紅中', tai: 1 }], tai: 2,
  dealerTai: 1, payments: [], deltas: [0, 0, 0, 0], revealed: [], winner: 0, ...r,
});

test('莊家自摸：三筆都含莊家台，明細列出莊家與連拉，合計包含', () => {
  const s = settlementSummary(result({ winner: 0, dealerTai: 3, payments: [1, 2, 3].map((from) => ({ from, to: 0, tai: 5, amount: 1500 })) }), match);
  assert.deepEqual(s.rows.slice(-2), [{ name: '莊家', tai: 1 }, { name: '連1拉1', tai: 2 }]);
  assert.equal(s.total, 5);
  assert.equal(s.payLine, '三家各付 500＋5台×200＝1,500');
});

test('閒家自摸：只有莊家那筆多付，明細不列莊家，付款說明寫出差額', () => {
  const s = settlementSummary(result({
    winner: 1,
    payments: [{ from: 0, to: 1, tai: 3, amount: 1100 }, { from: 2, to: 1, tai: 2, amount: 900 }, { from: 3, to: 1, tai: 2, amount: 900 }],
  }), match);
  assert.equal(s.rows.some((x) => x.name === '莊家'), false);
  assert.equal(s.total, 2);
  assert.equal(s.payLine, '莊家付 1,100（多 1 台莊家台），閒家各付 900');
});

test('莊家放槍：那一筆含莊家台；閒家互相放槍：不提莊家', () => {
  const dealerLoses = settlementSummary(result({ winType: 'ron', winner: 2, loser: 0, payments: [{ from: 0, to: 2, tai: 3, amount: 1100 }] }), match);
  assert.deepEqual(dealerLoses.rows.at(-1), { name: '莊家', tai: 1 });
  assert.equal(dealerLoses.total, 3);
  assert.equal(dealerLoses.payLine, '甲支付 500＋3台×200＝1,100');

  const nonDealer = settlementSummary(result({ winType: 'ron', winner: 2, loser: 3, payments: [{ from: 3, to: 2, tai: 2, amount: 900 }] }), match);
  assert.equal(nonDealer.total, 2);
  assert.equal(nonDealer.rows.some((x) => x.name === '莊家'), false);
  assert.equal(nonDealer.payLine, '丁支付 500＋2台×200＝900');
});

test('結算面板：顯示合計與付款說明，明細區塊落在牌與分數框之間', () => {
  const scene = buildScene(buildFixture('settlement'));
  const texts = scene.items.filter((i) => i.type === 'text');
  const total = texts.find((t) => t.text === '合計 3 台');
  assert.ok(total, '應顯示合計 3 台');
  assert.ok(texts.some((t) => String(t.text).startsWith('莊家付 1,300')), '閒家自摸時應寫出莊家多付');
  const P = L.PANELS.settlement;
  const deltasTop = P.y + P.h - 142;
  assert.ok(total.y + 14 < deltasTop, '合計不能壓到分數框');
  // 明細：自摸、紅中、花牌各 1 台（標題「自摸」另計）
  assert.equal(texts.filter((t) => t.text === '紅中' || t.text === '花牌').length, 2);
  assert.equal(texts.filter((t) => t.text === '1 台').length, 3);
});

test('可以吃碰時，可取的那張牌放大顯示在桌面上方中央；其他時候不顯示', () => {
  const claim = groundTruth(buildScene(buildFixture('claim')));
  const spot = claim.filter((t) => t.area === 'claim');
  assert.equal(spot.length, 1);
  assert.equal(spot[0].label, 'E');
  assert.equal(spot[0].seat, 2);
  const [x, y, w, h] = spot[0].bounds;
  assert.deepEqual([x + w / 2, y + h / 2], [L.CLAIM_SPOTLIGHT.cx, L.CLAIM_SPOTLIGHT.cy]);
  for (const name of ['turn', 'ready', 'longRivers', 'settlement']) {
    assert.equal(groundTruth(buildScene(buildFixture(name))).filter((t) => t.area === 'claim').length, 0, name);
  }
});
