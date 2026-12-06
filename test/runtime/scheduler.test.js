import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Gate, ImmediateScheduler, RealtimeScheduler, sleep } from '../../src/runtime/scheduler.js';
import { FakeClock } from './fake-clock.js';

test('RealtimeScheduler 依速度倍率停頓，可被中止', async () => {
  const clock = new FakeClock();
  const scheduler = new RealtimeScheduler({ clock, speed: 2, paceMs: { think: 1000 } });
  let done = false;
  const waiting = scheduler.pace('think').then(() => { done = true; });
  clock.advance(499);
  await Promise.resolve();
  assert.equal(done, false);
  clock.advance(1);
  await waiting;
  assert.equal(done, true);

  const controller = new AbortController();
  let woke = false;
  const aborted = scheduler.pace('think', controller.signal).then(() => { woke = true; });
  controller.abort();
  await aborted;
  assert.equal(woke, true);
  assert.equal(clock.pending, 0, '中止後計時器要清掉');
  assert.throws(() => scheduler.setSpeed(0), /速度/);
});

test('ImmediateScheduler 不停頓，但會定期讓出執行緒', async () => {
  let now = 0;
  const scheduler = new ImmediateScheduler({ clock: { now: () => now, setTimeout, clearTimeout }, sliceMs: 10 });
  await scheduler.pace('think');
  now = 50;
  let yielded = false;
  setImmediate(() => { yielded = true; });
  await scheduler.pace('think');
  assert.equal(yielded, true);
});

test('sleep 遇到已中止的 signal 立即返回', async () => {
  const clock = new FakeClock();
  const controller = new AbortController();
  controller.abort();
  await sleep(clock, 5000, controller.signal);
  assert.equal(clock.pending, 0);
});

test('Gate：暫停時等待，單步放行一個，繼續全部放行', async () => {
  const gate = new Gate();
  await gate.wait();
  gate.pause();
  const order = [];
  const a = gate.wait().then(() => order.push('a'));
  const b = gate.wait().then(() => order.push('b'));
  await Promise.resolve();
  assert.deepEqual(order, []);
  gate.step();
  await a;
  assert.deepEqual(order, ['a']);
  gate.resume();
  await b;
  assert.deepEqual(order, ['a', 'b']);
  const controller = new AbortController();
  gate.pause();
  const c = gate.wait(controller.signal);
  controller.abort();
  await c;
  assert.equal(gate.waiters.length, 0);
});
