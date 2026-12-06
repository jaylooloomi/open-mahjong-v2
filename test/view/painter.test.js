// @ts-check
/**
 * Node 沒有 canvas：用記錄呼叫的假 2D context 跑過每個局面與每種牌面，
 * 確認繪製程式不會丟錯，且照場景指令畫（例如動畫中隱藏的牌真的沒畫）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paintScene, TABLE_OUTLINE } from '../../src/view/canvas-painter.js';
import { TilePainter, paintFace } from '../../src/view/tile-painter.js';
import { buildScene } from '../../src/view/scene.js';
import { FIXTURE_NAMES, buildFixture } from '../../src/view/fixtures.js';
import { NAMES } from '../../src/core/tiles.js';

/** 假的 CanvasRenderingContext2D：方法呼叫都記下來，屬性照存。 */
function mockContext() {
  /** @type {Array<[string, ...unknown[]]>} */
  const calls = [];
  /** @type {Record<string|symbol, unknown>} */
  const state = { calls };
  const ctx = new Proxy(state, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol' || prop === 'then') return undefined;
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (prop === 'measureText') return (/** @type {string} */ s) => ({ width: String(s).length * 8 });
      return (/** @type {unknown[]} */ ...args) => {
        calls.push([prop, ...args]);
      };
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
  return /** @type {any} */ (ctx);
}

function mockTilePainter() {
  const faces = mockContext();
  const painter = new TilePainter({ createCanvas: () => /** @type {any} */ ({ getContext: () => faces }) });
  return { painter, faces };
}

test('每個局面都能畫完，不丟錯', () => {
  for (const name of FIXTURE_NAMES) {
    const ctx = mockContext();
    const { painter } = mockTilePainter();
    painter.setPixelScale(1.5);
    const scene = buildScene(buildFixture(name));
    assert.doesNotThrow(() => paintScene(ctx, scene, { tilePainter: painter, pixelScale: 1.5 }), name);
    assert.ok(ctx.calls.length > 100, name);
  }
});

test('每種牌面、每種擺法都能畫', () => {
  const { painter } = mockTilePainter();
  const ctx = mockContext();
  for (let kind = 0; kind < 42; kind++) {
    for (const style of ['stand', 'flat', 'back', 'sideLeft', 'sideRight']) {
      for (const extra of [{}, { outline: 'selected', dim: true }, { rotation: Math.PI / 2 }, { outline: 'latest' }, { outline: 'win' }]) {
        assert.doesNotThrow(() => painter.draw(ctx, { x: 10, y: 20, w: 35, h: 50, kind, style, edge: 8, ...extra }), `${kind} ${style}`);
      }
    }
  }
  assert.doesNotThrow(() => painter.draw(ctx, { x: 0, y: 0, w: 24, h: 42, kind: null, style: 'back', edge: 5 }));
});

test('牌面圖案：萬子是數字＋紅色萬，字牌與花牌寫上名稱', () => {
  /** @param {number} kind */
  const texts = (kind) => {
    const ctx = mockContext();
    paintFace(ctx, kind, 50, 70);
    return ctx.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]);
  };
  assert.deepEqual(texts(3), ['四', '萬']);
  assert.deepEqual(texts(27), ['東']);
  assert.deepEqual(texts(31), ['中']);
  assert.deepEqual(texts(32), ['發']);
  assert.deepEqual(texts(33), []);
  assert.deepEqual(texts(34), ['春', '1']);
  assert.deepEqual(texts(41), ['竹', '4']);
  for (let kind = 9; kind < 27; kind++) assert.deepEqual(texts(kind), [], NAMES[kind]);
});

test('牌面依像素大小快取，倍率改變時重畫', () => {
  let created = 0;
  const faces = mockContext();
  const painter = new TilePainter({
    createCanvas: () => {
      created++;
      return /** @type {any} */ ({ getContext: () => faces });
    },
  });
  const ctx = mockContext();
  const item = { x: 0, y: 0, w: 35, h: 50, kind: 5, style: 'flat', edge: 10 };
  painter.draw(ctx, item);
  painter.draw(ctx, { ...item, x: 50 });
  assert.equal(created, 1);
  painter.setPixelScale(2);
  painter.draw(ctx, item);
  assert.equal(created, 2);
});

test('動畫中隱藏的牌與它的標記不畫，飛行中的牌畫在最上層', () => {
  const frame = buildFixture('ready');
  const scene = buildScene(frame);
  const last = /** @type {{tile:number}} */ (frame.observation.lastDiscard);
  /** @type {any[]} */
  const drawn = [];
  const painter = /** @type {any} */ ({ draw: (/** @type {any} */ _ctx, /** @type {any} */ item) => drawn.push(item) });
  const ctx = mockContext();
  const flying = { type: 'tile', x: 1, y: 2, w: 35, h: 50, kind: 7, style: 'flat', edge: 10 };
  paintScene(ctx, scene, { tilePainter: painter, hideTileId: last.tile, flying });
  assert.ok(!drawn.some((it) => it.tileId === last.tile));
  assert.equal(drawn[drawn.length - 1], flying);
  // 不隱藏時那張牌有畫
  drawn.length = 0;
  paintScene(mockContext(), scene, { tilePainter: painter });
  assert.ok(drawn.some((it) => it.tileId === last.tile));
});

test('參考圖疊在最上層，透明度照設定', () => {
  const ctx = mockContext();
  const { painter } = mockTilePainter();
  const image = /** @type {any} */ ({ width: 1150, height: 720 });
  paintScene(ctx, buildScene(buildFixture('claim')), { tilePainter: painter, overlay: { image, opacity: 0.4 } });
  const at = ctx.calls.map((/** @type {any[]} */ c) => c[0]).lastIndexOf('drawImage');
  const last = ctx.calls[at];
  assert.equal(last[1], image);
  assert.deepEqual(last.slice(2), [0, 0, 1150, 720]);
  assert.deepEqual(ctx.calls.slice(at + 1).map((/** @type {any[]} */ c) => c[0]), ['restore']);
  assert.equal(ctx.globalAlpha, 0.4);
});

test('牌桌梯形沿著左右牌架的斜線', () => {
  assert.equal(TABLE_OUTLINE.length, 4);
  const [tl, tr, br, bl] = TABLE_OUTLINE;
  assert.ok(tl[1] === tr[1] && bl[1] === br[1] && tl[1] < bl[1]);
  assert.ok(tl[0] > bl[0] && tr[0] < br[0]);
});
