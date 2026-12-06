// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStaticServer, parseArgs, ROOT } from '../../scripts/serve.js';

/** @param {import('node:http').Server} server */
async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

/** @param {import('node:http').Server} server */
function close(server) {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(() => resolve(undefined)));
}

test('靜態伺服器：/ 給 index.html、ES 模組是 text/javascript、擋住專案外與隱藏檔', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mahjong-serve-'));
  const site = path.join(dir, 'site');
  await mkdir(path.join(site, 'src'), { recursive: true });
  await writeFile(path.join(site, 'index.html'), '<!DOCTYPE html><title>ok</title>');
  await writeFile(path.join(site, 'src', 'a.js'), 'export const a = 1;');
  await writeFile(path.join(site, '.secret'), 'no');
  await writeFile(path.join(dir, 'outside.txt'), 'no');
  const overlay = path.join(dir, 'ref.png');
  await writeFile(overlay, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const server = createStaticServer({ root: site, overlay });
  const base = await listen(server);
  t.after(async () => {
    await close(server);
    await rm(dir, { recursive: true, force: true });
  });

  /** @param {string} p */
  const get = async (p) => {
    const res = await fetch(base + p);
    const body = await res.text();
    return { status: res.status, type: res.headers.get('content-type') ?? '', cache: res.headers.get('cache-control'), body };
  };
  const index = await get('/');
  assert.equal(index.status, 200);
  assert.match(index.type, /^text\/html/);
  assert.match(index.body, /<title>ok<\/title>/);
  assert.equal(index.cache, 'no-store');
  const mod = await get('/src/a.js');
  assert.equal(mod.status, 200);
  assert.match(mod.type, /^text\/javascript/);
  assert.equal((await get('/..%2foutside.txt')).status, 403);
  assert.equal((await get('/%2e%2e/outside.txt')).status, 404);
  assert.equal((await get('/.secret')).status, 403);
  assert.equal((await get('/missing.js')).status, 404);
  const png = await get('/__overlay.png');
  assert.equal(png.status, 200);
  assert.equal(png.type, 'image/png');
  const post = await fetch(`${base}/`, { method: 'POST' });
  await post.text();
  assert.equal(post.status, 405);
});

test('沒有指定參考圖時 /__overlay.png 是 404；預設根目錄是專案', async (t) => {
  const server = createStaticServer();
  const base = await listen(server);
  t.after(() => close(server));
  const res = await fetch(`${base}/__overlay.png`);
  await res.text();
  assert.equal(res.status, 404);
  const preview = await fetch(`${base}/preview.html`);
  assert.equal(preview.status, 200);
  assert.match(await preview.text(), /src\/view\/preview\.js/);
  const layout = await fetch(`${base}/src/view/layout.js`);
  await layout.text();
  assert.match(layout.headers.get('content-type') ?? '', /^text\/javascript/);
  assert.equal(path.basename(ROOT), path.basename(path.resolve(import.meta.dirname, '..', '..')));
});

test('命令列參數', () => {
  assert.deepEqual(parseArgs([]), { port: 8790, host: '127.0.0.1', overlay: null });
  const o = parseArgs(['--port', '9000', '--host', '0.0.0.0', '--overlay', 'x.png']);
  assert.equal(o.port, 9000);
  assert.equal(o.host, '0.0.0.0');
  assert.equal(o.overlay, path.resolve('x.png'));
  assert.throws(() => parseArgs(['--port']), /缺少值/);
  assert.throws(() => parseArgs(['--port', 'abc']), /--port/);
  assert.throws(() => parseArgs(['--what']), /不認得/);
});
