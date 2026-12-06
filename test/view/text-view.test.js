// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TextView, formatEvent, formatBoard } from '../../src/view/text-view.js';
import { NullView } from '../../src/view/null-view.js';
import { buildFixture } from '../../src/view/fixtures.js';

const NAMES = ['玩家', '電腦甲', '電腦乙', '電腦丙'];
const EAST = 27 * 4; // 東的第一張實體牌

test('文字模式預設每個動作一行，結果含台數與輸贏，不印整桌', () => {
  /** @type {string[]} */
  const out = [];
  const view = new TextView({ write: (s) => out.push(s) });
  assert.equal(view.name, 'text');
  view.present(buildFixture('claim'), [
    { seq: 1, type: 'draw', seat: 1, tile: 5 },
    { seq: 2, type: 'discard', seat: 2, tile: EAST },
    { seq: 3, type: 'pong', seat: 0, tile: EAST, data: { from: 2 } },
    { seq: 4, type: 'win', seat: 0, tile: 8, data: { winType: 'tsumo', loser: null, tai: 3, items: [{ name: '自摸', tai: 1 }, { name: '門清', tai: 1 }, { name: '正花', tai: 1 }], deltas: [3500, -1100, -1300, -1100] } },
  ]);
  assert.equal(out.length, 3);
  assert.ok(out.every((s) => s.endsWith('\n') && !s.slice(0, -1).includes('\n')));
  assert.equal(out[0], '電腦乙 打 東\n');
  assert.equal(out[1], '玩家 碰 電腦乙 的 東\n');
  assert.match(out[2], /玩家 自摸 三萬，3 台（自摸1、門清1、正花1）/);
  assert.match(out[2], /玩家 \+3,500/);
  assert.match(out[2], /電腦乙 -1,300/);
});

test('沒有事件時不輸出；present 可收到 null frame', () => {
  /** @type {string[]} */
  const out = [];
  const view = new TextView({ write: (s) => out.push(s) });
  view.present(buildFixture('turn'), []);
  view.present(null, [{ seq: 1, type: 'exhaustiveDraw', data: { remaining: 16 } }]);
  assert.equal(out.length, 1);
  assert.match(out[0], /流局/);
});

test('看不到的資訊不印：別家摸的牌、配牌、暗槓', () => {
  const ctx = { names: NAMES, viewer: 0 };
  assert.equal(formatEvent({ seq: 1, type: 'draw', seat: 1, tile: 5 }, ctx), '電腦甲 摸牌');
  assert.equal(formatEvent({ seq: 1, type: 'draw', seat: 0, tile: 5 }, ctx), '玩家 摸 二萬');
  assert.equal(formatEvent({ seq: 1, type: 'draw', seat: 1, tile: 5 }, { names: NAMES, viewer: -1 }), '電腦甲 摸 二萬');
  assert.equal(formatEvent({ seq: 1, type: 'concealedKong', seat: 1, data: { kind: 30, tiles: [120, 121, 122, 123] } }, ctx), '電腦甲 暗槓');
  assert.equal(formatEvent({ seq: 1, type: 'concealedKong', seat: 0, data: { kind: 30 } }, ctx), '玩家 暗槓 北');
  assert.equal(formatEvent({ seq: 1, type: 'deal', seat: 2, data: { tiles: [0, 4, 8] } }, ctx), '電腦乙 配牌 3 張');
  assert.equal(formatEvent({ seq: 1, type: 'deal', seat: 0, data: { tiles: [0, 4, 8] } }, ctx), '玩家 配牌：1m 2m 3m');
});

test('各種動作的文字', () => {
  const ctx = { names: NAMES, viewer: -1 };
  assert.equal(formatEvent({ seq: 1, type: 'chow', seat: 1, tile: 84, data: { from: 0, base: 20 } }, ctx), '電腦甲 吃 玩家 的 四條（三四五條）');
  assert.equal(formatEvent({ seq: 1, type: 'kong', seat: 3, tile: 100, data: { from: 1 } }, ctx), '電腦丙 槓 電腦甲 的 八條');
  assert.equal(formatEvent({ seq: 1, type: 'addedKong', seat: 2, tile: 116, data: { kind: 29 } }, ctx), '電腦乙 加槓 西');
  assert.equal(formatEvent({ seq: 1, type: 'ready', seat: 1, tile: 3, data: { earth: true } }, ctx), '電腦甲 宣告地聽');
  assert.equal(formatEvent({ seq: 1, type: 'discard', seat: 1, tile: 3, data: { ready: true } }, ctx), '電腦甲 打 一萬（聽）');
  assert.equal(formatEvent({ seq: 1, type: 'flower', seat: 0, tile: 136 }, ctx), '玩家 補花 春');
  const ron = formatEvent({ seq: 1, type: 'win', seat: 2, tile: 0, data: { winType: 'ron', loser: 3, tai: 2, items: [], deltas: [0, 0, 1100, -1100] } }, ctx);
  assert.match(String(ron), /電腦乙 胡 一萬，2 台，電腦丙放槍/);
});

test('verbosity：0 只印開局與結果，2 會加印摸牌，並在局末印整桌', () => {
  const events = [
    { seq: 1, type: 'handStart', data: { dealer: 2, roundWind: 0, dealerStreak: 1 } },
    { seq: 2, type: 'draw', seat: 0, tile: 5 },
    { seq: 3, type: 'discard', seat: 0, tile: 5 },
    { seq: 4, type: 'exhaustiveDraw', data: { remaining: 16 } },
  ];
  /** @type {string[]} */
  const quiet = [];
  new TextView({ write: (s) => quiet.push(s), verbosity: 0 }).present(buildFixture('claim'), events);
  assert.equal(quiet.length, 2);
  assert.equal(quiet[0], '── 東風南局 第2局　莊家 電腦乙（連莊 1） ──\n');
  /** @type {string[]} */
  const loud = [];
  new TextView({ write: (s) => loud.push(s), verbosity: 2 }).present(buildFixture('claim'), events);
  assert.equal(loud.length, 5);
  assert.match(loud[4], /剩 60 張/);
});

test('整桌文字：暗手只在看得到時列出，牌河標出被拿走與聽牌的牌', () => {
  const board = formatBoard(buildFixture('opponentMelds'));
  assert.match(board, /下 西 玩家/);
  assert.match(board, /右 北 電腦甲 .*手 ×10/);
  assert.match(board, /暗槓■■■■/);
  assert.match(board, /\[2p\]/);
  const ready = formatBoard(buildFixture('ready'));
  assert.match(ready, /\*8p/);
  assert.match(ready, /可選：打/);
});

test('NullView 不需要 Frame，只計數', () => {
  const view = new NullView();
  assert.equal(view.name, 'null');
  assert.equal(view.needsFrames, false);
  view.present(null, [{ seq: 1, type: 'discard' }]);
  view.present(null, []);
  assert.equal(view.presents, 2);
  assert.equal(view.eventCount, 1);
  view.dispose();
});
