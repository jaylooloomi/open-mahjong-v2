// @ts-check
/**
 * 劇本重播：畫面是時間的純函式，任一秒的倒數、放大圈、提示列、喊聲、自摸後的分段都照影片。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReplayModel } from '../../src/runtime/replay.js';
import { VIDEO_HAND1 } from '../../src/core/scripts/video-hand1.js';
import { kindOf, labelOf } from '../../src/core/tiles.js';

const model = new ReplayModel(VIDEO_HAND1);
const at = (/** @type {number} */ t) => /** @type {any} */ (model.frameAt(t));
const label = (/** @type {number} */ id) => labelOf(kindOf(id));

test('開場：抓位、玩家資訊、四輪配牌（128 → 64）、補花理牌（→ 60），20.5 秒莊家摸牌（→ 59）才開始打', () => {
  assert.equal(at(17).ui.stage, 'intro');
  assert.equal(at(17).ui.intro.stage, 'seatDraw');
  assert.equal(at(17).observation.seats[0].hand.length, 0);
  assert.equal(at(18.5).ui.intro.stage, 'info');
  // 影片 19.75 秒你有 12 張、20.0 秒 16 張，照配牌當下的順序（還沒理牌，花還在手上）
  const twelve = at(19.75).observation;
  assert.equal(twelve.seats[0].hand.map(label).join(' '), VIDEO_HAND1.hands[0].split(' ').slice(0, 12).join(' '));
  assert.equal(twelve.seats[1].concealedCount, 12);
  assert.equal(at(19.9).observation.wall.drawable, 80);
  assert.equal(at(19.8).ui.intro.counter, null, '剩餘張數還沒滑下來');
  assert.ok(at(19.9).ui.intro.counter > 0 && at(19.9).ui.intro.counter < 1, '正在從上方滑下來');
  const sixteen = at(20.1);
  assert.equal(sixteen.ui.intro.stage, 'deal');
  assert.equal(sixteen.observation.wall.drawable, 64);
  assert.equal(sixteen.ui.intro.counter, 1);
  assert.equal(sixteen.observation.seats[0].hand.map(label).join(' '), VIDEO_HAND1.hands[0]);
  // 補花理牌：你的梅菊換成北、中，排好
  const sorted = at(20.4).observation;
  assert.equal(sorted.wall.drawable, 60);
  assert.equal(sorted.seats[0].hand.map(label).join(' '), '6m 6m 1p 6p 7p 8p 1s 4s 6s 6s N N N C P P');
  assert.equal(sorted.seats[1].concealedCount, 16, '莊家還沒摸第 17 張');
  assert.equal(at(20.6).ui.stage, 'play');
  assert.equal(at(20.6).observation.wall.drawable, 59);
});

test('四家都有 5 秒倒數，從摸牌（第一手從補花理牌後）起算，倒數完就消失', () => {
  assert.deepEqual(at(21.0).ui.turnTimer, { seat: 1, seconds: 5 });
  assert.equal(at(21.55).ui.turnTimer.seconds, 5, '影片 21.57 秒才變 4');
  assert.equal(at(21.6).ui.turnTimer.seconds, 4);
  assert.equal(at(22.0).ui.turnTimer.seconds, 4);
  assert.equal(at(22.8).ui.turnTimer, null, '出牌後到下一家摸牌前沒有倒數');
  assert.deepEqual(at(23.5).ui.turnTimer, { seat: 2, seconds: 5 });
  assert.deepEqual(at(27.5).ui.turnTimer, { seat: 0, seconds: 4 });
  assert.equal(at(50.5).ui.turnTimer.seconds, 1, '下家那手想了很久');
  assert.equal(at(51.5).ui.turnTimer, null, '倒數完就消失');
  assert.deepEqual(at(32.0).ui.turnTimer, { seat: 2, seconds: 4 }, '槓完補牌也重新倒數');
});

test('出牌放大圈：打出後短暫出現在出牌那家；輪到你決定吃碰時一直留著', () => {
  assert.equal(at(22.7).ui.discardPop.seat, 1);
  assert.equal(label(at(22.7).ui.discardPop.tile), 'F');
  assert.equal(at(23.2).ui.discardPop, null);
  const claim = at(44.5);
  assert.equal(claim.ui.discardPop.seat, 3);
  assert.equal(label(claim.ui.discardPop.tile), 'P');
  assert.equal(claim.ui.buttons.pong, true);
  assert.equal(claim.ui.promptMode, 'main', '提示列在 → 鬧鐘移到正中');
  // 影片：上家 43.5 打白板，44.0 還是 5、44.5 已經 4
  assert.equal(at(44.0).ui.turnTimer.seconds, 5);
  assert.equal(at(44.5).ui.turnTimer.seconds, 4);
});

test('你的提示列：碰後可聽、取消就收起、之後是補聽；吃的提示、自摸', () => {
  const afterPong = at(45.2);
  assert.equal(afterPong.ui.callout.kind, 'pong');
  assert.equal(afterPong.ui.callout.seat, 0);
  assert.equal(afterPong.ui.buttons.ready, true);
  assert.equal(afterPong.ui.readyStyle, 'ready');
  assert.equal(at(59.5).ui.promptMode, 'main');
  assert.equal(at(59.5).ui.readyStyle, 'ready');
  assert.equal(at(60.15).ui.promptMode, 'none', '60.1 按了取消');
  assert.equal(at(69.0).ui.readyStyle, 'lateReady');
  assert.equal(at(80.0).ui.readyStyle, 'lateReady');
  assert.equal(at(95.8).ui.buttons.chow, true);
  assert.equal(label(at(95.8).ui.discardPop.tile), '3p');
  const tsumo = at(97.0);
  assert.equal(tsumo.ui.buttons.win, true);
  assert.equal(tsumo.ui.buttons.winLabel, '自摸');
});

test('別家吃碰槓聽喊聲；下家吃完打 5 筒聽牌', () => {
  assert.equal(at(31.0).ui.callout.kind, 'kong');
  assert.equal(at(31.0).ui.callout.seat, 2);
  assert.equal(at(62.0).ui.callout.kind, 'pong');
  assert.equal(at(72.0).ui.callout.kind, 'chow');
  assert.equal(at(74.0).ui.callout.kind, 'ready');
  assert.equal(at(74.0).observation.seats[1].ready.declared, true);
  assert.equal(at(73.0).observation.seats[1].ready.declared, false);
});

test('自摸後依序（時間照影片）：綠光、自摸大字、推倒、過場、結算面板、全開看牌', () => {
  assert.equal(at(97.8).ui.stage, 'winGrab');
  assert.equal(at(98.3).ui.stage, 'winText');
  assert.equal(at(99.4).ui.stage, 'winText');
  assert.equal(at(99.9).ui.stage, 'winPush');
  assert.equal(at(100.4).ui.stage, 'winCutIn');
  assert.equal(at(102.6).ui.stage, 'winCutIn', '白光後贏家人物還在橫幅上');
  const s = at(102.8);
  assert.equal(s.ui.stage, 'settlement');
  assert.deepEqual(s.ui.settlement.result.netDeltas, [2975, -1300, -1100, -1100]);
  assert.equal(at(105.2).ui.stage, 'settlement');
  assert.ok(Math.abs(at(98.8).ui.winSequence.stageAge - 0.8) < 1e-9, '每一段從 0 起算');
  const r = at(105.4);
  assert.equal(r.ui.stage, 'reveal');
  assert.equal(r.observation.phase, 'end');
  assert.equal(r.ui.replay.reward, 3);
});

test('全開看牌的牌牆：照影片逐張抄錄的剩餘 50 張（下方 1 張、左方 18 墩、上方 7 墩，右方摸完）', () => {
  const wall = at(108.5).ui.revealWall;
  assert.deepEqual(wall.map((/** @type {number[][]} */ side) => side.reduce((n, st) => n + st.length, 0)), [1, 0, 13, 36]);
  // 牌頭順序：下方剩的那墩 → 左方由下往上 → 上方由左往右，每墩上層先
  const seq = [0, 3, 2].flatMap((seat) => wall[seat].flat()).map(label);
  assert.deepEqual(seq, VIDEO_HAND1.draws.split(' ').slice(23));
  assert.equal(at(103.0).ui.revealWall, undefined, '結算時還沒有');
});

test('整段時間軸每 0.1 秒都畫得出畫面，剩餘張數跟影片讀數一樣', async () => {
  const { buildScene, groundTruth } = await import('../../src/view/scene.js');
  const readings = new Map(VIDEO_HAND1.counterAt.map(([t, n]) => [Math.round(t * 10), n]));
  for (let k = Math.round(model.start * 10); k <= Math.round(model.end * 10); k++) {
    const frame = at(k / 10);
    const truth = groundTruth(buildScene(frame));
    assert.ok(truth.length > 0, `${k / 10}s 有畫面`);
    if (frame.ui.stage !== 'play') continue;
    const counter = truth.find((x) => x.type === 'counter')?.label;
    assert.equal(counter, String(frame.observation.wall.drawable), `${k / 10}s 畫面上的剩餘張數`);
    if (readings.has(k)) assert.equal(counter, String(readings.get(k)), `${k / 10}s 影片讀數`);
  }
});

test('播放器：照時鐘前進、暫停停住、跳轉立刻重畫、播到結尾自己停', async () => {
  const { ReplayPlayer } = await import('../../src/runtime/replay.js');
  let now = 0;
  /** @type {Array<{fn: () => void, at: number}>} */
  let timers = [];
  const clock = {
    now: () => now,
    setTimeout: (/** @type {() => void} */ fn, /** @type {number} */ ms) => { const t = { fn, at: now + ms }; timers.push(t); return t; },
    clearTimeout: (/** @type {any} */ h) => { timers = timers.filter((t) => t !== h); },
  };
  const advance = (/** @type {number} */ ms) => {
    const until = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > until) break;
      timers.shift();
      now = next.at;
      next.fn();
    }
    now = until;
  };
  /** @type {any[]} */
  const shown = [];
  const player = new ReplayPlayer({ model, view: { present: (f) => shown.push(f) }, clock });
  player.seek(43.0);
  assert.equal(shown.at(-1).ui.time, 43.0);
  player.play();
  advance(1500);
  assert.ok(Math.abs(player.time - 44.5) < 0.05, `播了 1.5 秒：${player.time}`);
  assert.equal(shown.at(-1).ui.buttons.pong, true, '畫面跟著到可以碰的那一刻');
  player.pause();
  const paused = player.time;
  advance(2000);
  assert.equal(player.time, paused, '暫停時不動');
  player.setRate(2);
  player.play();
  advance(1000);
  assert.ok(Math.abs(player.time - (paused + 2)) < 0.05, '兩倍速');
  player.seek(model.end - 0.2);
  advance(1000);
  assert.equal(player.playing, false, '播到結尾停下');
  assert.equal(player.time, model.end);
  player.dispose();
  assert.equal(timers.length, 0, '不留計時器');
});
