import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HumanController, HumanSeatAgent } from '../../src/runtime/human.js';
import { kindFromLabel, kindOf } from '../../src/core/tiles.js';
import { autoplayUntil, discardOf, newHand } from '../core/helpers.js';
import { FakeClock } from './fake-clock.js';

const k = (label) => kindFromLabel(label);

/** 上家（座位 3，莊）打 5m，座位 0 有三種吃法 */
function chowScenario() {
  const engine = newHand({
    dealer: 3,
    hands: [
      '3m 4m 6m 7m 1p 1p 2p 2p 3p 3p 4p 4p 5p 5p 9s 9s',
      '', '',
      '5m 1s 2s 3s 4s 5s 6s 7s 8s E S W N C F P',
    ],
    draws: '9p',
  });
  engine.submit(3, discardOf(engine, 3, '5m'));
  return engine;
}

/** 座位 0（莊）摸到東，打東或 9s 都能聽 */
function readyScenario() {
  return newHand({ dealer: 0, hands: ['1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p 5p 6p 9s'], draws: 'E 1s 1s 1s 2s' });
}

function controller(options = {}) {
  const clock = new FakeClock();
  const human = new HumanController({ seat: 0, clock, turnSeconds: 0, claimSeconds: 0, ...options });
  const toasts = [];
  let changes = 0;
  human.onToast((text) => toasts.push(text));
  human.onChange(() => { changes++; });
  return { human, clock, toasts, changes: () => changes };
}

function begin(human, engine) {
  const done = [];
  human.begin(engine.observe(0), engine.requestFor(0), (action) => done.push(action));
  return done;
}

test('吃牌有三種組合時先列出選項，可取消回主選單', () => {
  const engine = chowScenario();
  const { human } = controller();
  const done = begin(human, engine);
  assert.equal(human.ui.promptMode, 'main');
  assert.deepEqual({ ...human.ui.buttons }, { chow: true, pong: false, kong: false, ready: false, win: false, winLabel: '胡', cancel: true });
  human.handleHit({ kind: 'button', button: 'chow' });
  assert.equal(human.ui.promptMode, 'variants');
  assert.deepEqual(human.ui.variants.map((v) => v.id), ['chow-2', 'chow-3', 'chow-4']);
  assert.equal(human.ui.variants[0].label, '三萬四萬五萬');
  human.handleHit({ kind: 'button', button: 'cancel' });
  assert.equal(human.ui.promptMode, 'main');
  assert.equal(done.length, 0);
  human.handleHit({ kind: 'button', button: 'chow' });
  human.handleHit({ kind: 'variant', id: 'chow-3' });
  assert.deepEqual(done, [{ type: 'chow', base: k('4m') }]);
  assert.equal(human.waiting, false);
  assert.equal(human.ui.promptMode, 'none');
  // 送出的動作引擎接受
  engine.submit(0, done[0]);
});

test('吃碰回合按取消等於放棄', () => {
  const engine = chowScenario();
  const { human } = controller();
  const done = begin(human, engine);
  human.handleHit({ kind: 'button', button: 'cancel' });
  assert.deepEqual(done, [{ type: 'pass' }]);
});

test('出牌：第一次點選牌浮起，第二次點才打出；也可設定單擊出牌', () => {
  const engine = readyScenario();
  const { human } = controller();
  const done = begin(human, engine);
  const tile = engine.players[0].hand.find((id) => kindOf(id) === k('1m'));
  human.handleHit({ kind: 'handTile', tile });
  assert.equal(human.ui.selectedTile, tile);
  assert.equal(done.length, 0);
  human.handleHit({ kind: 'handTile', tile });
  assert.deepEqual(done, [{ type: 'discard', tile }]);

  const quick = controller({ oneClickDiscard: true });
  const doneQuick = begin(quick.human, readyScenario());
  quick.human.handleHit({ kind: 'handTile', tile });
  assert.deepEqual(doneQuick, [{ type: 'discard', tile }]);
});

test('聽牌：按聽後只能選可聽的牌，並列出聽張與剩餘張數', () => {
  const engine = readyScenario();
  const { human, toasts } = controller();
  const done = begin(human, engine);
  assert.equal(human.ui.buttons.ready, true);
  assert.equal(human.ui.promptMode, 'main');
  human.handleHit({ kind: 'button', button: 'ready' });
  assert.equal(human.ui.promptMode, 'ready');
  const east = engine.players[0].drawn;
  const nine = engine.players[0].hand.find((id) => kindOf(id) === k('9s'));
  assert.deepEqual(human.ui.readyCandidates.map((c) => c.tile).sort((a, b) => a - b), [nine, east].sort((a, b) => a - b));
  const eastCandidate = human.ui.readyCandidates.find((c) => c.tile === east);
  assert.deepEqual(eastCandidate.waits, [{ kind: k('9s'), remaining: 3 }]);
  const oneMan = engine.players[0].hand.find((id) => kindOf(id) === k('1m'));
  human.handleHit({ kind: 'handTile', tile: oneMan });
  assert.ok(toasts.includes('打出這張不能聽牌'));
  assert.equal(done.length, 0);
  human.handleHit({ kind: 'handTile', tile: east });
  human.handleHit({ kind: 'handTile', tile: east });
  assert.deepEqual(done, [{ type: 'discard', tile: east, ready: true }]);
  engine.submit(0, done[0]);
  assert.equal(engine.players[0].ready.declared, true);
});

test('逾時：出牌回合打剛摸的牌，吃碰回合放棄；暫停時不倒數', () => {
  const engine = readyScenario();
  const { human, clock, toasts } = controller({ turnSeconds: 3, claimSeconds: 2 });
  const done = begin(human, engine);
  assert.deepEqual(human.ui.timer, { seat: 0, seconds: 3 });
  clock.advance(1000);
  assert.equal(human.ui.timer.seconds, 2);
  human.setTimerPaused(true);
  clock.advance(5000);
  assert.equal(human.ui.timer.seconds, 2);
  human.setTimerPaused(false);
  clock.advance(2000);
  assert.deepEqual(done, [{ type: 'discard', tile: engine.players[0].drawn }]);
  assert.ok(toasts.includes('逾時，自動出牌'));

  const claim = chowScenario();
  const doneClaim = begin(human, claim);
  clock.advance(2000);
  assert.deepEqual(doneClaim, [{ type: 'pass' }]);
});

test('已聽牌只能打剛摸的牌時自動摸打', () => {
  const engine = readyScenario();
  engine.submit(0, discardOf(engine, 0, 'E', true));
  autoplayUntil(engine, (e) => e.phase === 'turn' && e.turn.seat === 0);
  assert.equal(kindOf(engine.players[0].drawn), k('2s'));
  const { human, clock } = controller();
  const done = begin(human, engine);
  assert.deepEqual(human.ui.selectableTiles, []);
  assert.equal(done.length, 0);
  clock.advance(600);
  assert.deepEqual(done, [{ type: 'discard', tile: engine.players[0].drawn }]);
});

test('act() 只接受合法動作', () => {
  const engine = readyScenario();
  const { human } = controller();
  const done = begin(human, engine);
  assert.throws(() => human.act({ type: 'pong' }), /不合法/);
  human.act({ type: 'discard', tile: engine.players[0].drawn, ready: true });
  assert.deepEqual(done, [{ type: 'discard', tile: engine.players[0].drawn, ready: true }]);
  assert.throws(() => human.act({ type: 'pass' }), /不是你的回合/);
});

test('HumanSeatAgent：手動時等點擊，代打時交給電腦，等待中可由電腦接手', async () => {
  const engine = readyScenario();
  const { human } = controller();
  let manual = true;
  const fallback = { name: 'bot', decide: (_obs, req) => req.options.find((o) => o.type === 'discard' && !o.ready) };
  const agent = new HumanSeatAgent({ controller: human, fallback, isManual: () => manual });
  const pending = agent.decide(engine.observe(0), engine.requestFor(0));
  assert.equal(human.waiting, true);
  await agent.takeover();
  assert.equal(human.waiting, false);
  assert.equal((await pending).type, 'discard');
  manual = false;
  const direct = agent.decide(engine.observe(0), engine.requestFor(0));
  assert.equal(direct.type, 'discard');
  assert.equal(human.waiting, false);
});
