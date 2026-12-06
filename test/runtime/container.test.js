import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Container, ResolutionError } from '../../src/di/container.js';

test('singleton 只建立一次，transient 每次重建', () => {
  const c = new Container();
  let built = 0;
  c.register('a', () => ({ n: ++built }));
  c.register('b', () => ({ n: ++built }), { lifetime: 'transient' });
  assert.equal(c.resolve('a'), c.resolve('a'));
  assert.notEqual(c.resolve('b'), c.resolve('b'));
  assert.equal(built, 3);
});

test('工廠可以解析其他 token；重新註冊會覆蓋並丟掉舊實例', () => {
  const c = new Container();
  c.registerValue('name', '甲');
  c.register('greeting', (c) => `你好，${c.resolve('name')}`);
  assert.equal(c.resolve('greeting'), '你好，甲');
  c.register('greeting', (c) => `嗨，${c.resolve('name')}`);
  assert.equal(c.resolve('greeting'), '嗨，甲');
});

test('沒註冊與循環相依會丟出含解析路徑的錯誤', () => {
  const c = new Container();
  c.register('a', (c) => c.resolve('b'));
  c.register('b', (c) => c.resolve('a'));
  c.register('x', (c) => c.resolve('missing'));
  assert.throws(() => c.resolve('a'), (error) => error instanceof ResolutionError && /循環相依/.test(error.message) && error.path.join('>') === 'a>b>a');
  assert.throws(() => c.resolve('x'), (error) => error instanceof ResolutionError && error.path.join('>') === 'x>missing');
  assert.equal(c.resolveOptional('missing', 42), 42);
});

test('工廠丟錯會包成 ResolutionError 並保留原因', () => {
  const c = new Container();
  c.register('bad', () => { throw new Error('壞掉'); });
  assert.throws(() => c.resolve('bad'), (error) => error instanceof ResolutionError && /建立 bad 失敗：壞掉/.test(error.message) && error.cause.message === '壞掉');
});

test('fork 複製註冊表，覆寫副本不影響原容器', () => {
  const c = new Container();
  const shared = { id: 1 };
  c.registerValue('shared', shared);
  c.register('view', () => 'canvas');
  c.register('session', (c) => ({ view: c.resolve('view'), shared: c.resolve('shared') }));
  const copy = c.fork();
  copy.register('view', () => 'null');
  assert.equal(c.resolve('session').view, 'canvas');
  assert.equal(copy.resolve('session').view, 'null');
  assert.equal(copy.resolve('session').shared, shared);
  assert.notEqual(copy.resolve('session'), c.resolve('session'));
  assert.deepEqual(copy.tokens(), ['session', 'shared', 'view']);
});
