#!/usr/bin/env node
// @ts-check
/**
 * 零依賴的本機靜態伺服器：提供專案根目錄
 * （/ → index.html 單檔版，/dev.html → 直接載入 src/ 模組的開發版，/preview.html → 畫面預覽）。
 *
 *   node scripts/serve.js [--port 8790] [--host 127.0.0.1] [--overlay <png 絕對路徑>]
 *
 * --overlay 只供比例校準：把指定的圖片放在 /__overlay.png，預覽頁可半透明疊在畫面上比對。
 * 圖片直接從原路徑讀取，不會複製進專案。
 */
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.ndjson': 'application/x-ndjson; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
});

const OVERLAY_PATH = '/__overlay.png';

/** @param {string} file */
const mimeOf = (file) => MIME[/** @type {keyof typeof MIME} */ (path.extname(file).toLowerCase())] ?? 'application/octet-stream';

/**
 * @param {{root?: string, overlay?: string|null}} [options]
 * @returns {http.Server}
 */
export function createStaticServer({ root = ROOT, overlay = null } = {}) {
  const base = path.resolve(root);
  return http.createServer((req, res) => {
    serve(req, res, base, overlay).catch((err) => {
      if (!res.headersSent) send(res, 500, `伺服器錯誤：${err instanceof Error ? err.message : String(err)}`);
      else res.destroy();
    });
  });
}

/**
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @param {string} base
 * @param {string|null} overlay
 */
async function serve(req, res, base, overlay) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    send(res, 405, '只支援 GET／HEAD');
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch {
    send(res, 400, '網址格式錯誤');
    return;
  }
  if (pathname.includes('\0')) {
    send(res, 400, '網址格式錯誤');
    return;
  }
  if (pathname === OVERLAY_PATH) {
    if (!overlay) {
      send(res, 404, '沒有指定參考圖（啟動時加 --overlay <png 路徑>）');
      return;
    }
    await sendFile(req, res, overlay);
    return;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.resolve(base, `.${pathname}`);
  const relative = path.relative(base, file);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    send(res, 403, '不允許存取專案以外的檔案');
    return;
  }
  if (relative.split(path.sep).some((part) => part.startsWith('.'))) {
    send(res, 403, '不提供隱藏檔');
    return;
  }
  let info;
  try {
    info = await stat(file);
  } catch {
    send(res, 404, `找不到：${pathname}`);
    return;
  }
  if (info.isDirectory()) {
    res.statusCode = 301;
    res.setHeader('Location', `${pathname}/`);
    res.end();
    return;
  }
  await sendFile(req, res, file);
}

/**
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @param {string} file
 */
async function sendFile(req, res, file) {
  let info;
  try {
    info = await stat(file);
  } catch {
    send(res, 404, '找不到檔案');
    return;
  }
  if (!info.isFile()) {
    send(res, 404, '找不到檔案');
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', mimeOf(file));
  res.setHeader('Content-Length', info.size);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  await new Promise((resolve, reject) => {
    const stream = createReadStream(file);
    stream.on('error', reject);
    res.on('close', () => {
      stream.destroy();
      resolve(undefined);
    });
    stream.pipe(res);
  });
}

/**
 * @param {http.ServerResponse} res
 * @param {number} status
 * @param {string} message
 */
function send(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(`${message}\n`);
}

/** @param {string[]} argv */
export function parseArgs(argv) {
  const options = { port: 8790, host: '127.0.0.1', overlay: /** @type {string|null} */ (null) };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${arg} 後面缺少值`);
      return v;
    };
    if (arg === '--port') options.port = Number(value());
    else if (arg === '--host') options.host = value();
    else if (arg === '--overlay') options.overlay = path.resolve(value());
    else if (arg === '--help' || arg === '-h') {
      console.log('用法：node scripts/serve.js [--port 8790] [--host 127.0.0.1] [--overlay <png 絕對路徑>]');
      process.exit(0);
    } else throw new Error(`不認得的參數：${arg}`);
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) throw new Error('--port 必須是 0..65535 的整數');
  return options;
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }
  const server = createStaticServer({ overlay: options.overlay });
  server.on('error', (err) => {
    const code = /** @type {NodeJS.ErrnoException} */ (err).code;
    console.error(code === 'EADDRINUSE' ? `連接埠 ${options.port} 已被占用，改用 --port 指定其他連接埠` : `伺服器錯誤：${err.message}`);
    process.exit(1);
  });
  server.listen(options.port, options.host, () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : options.port;
    const host = options.host.includes(':') ? `[${options.host}]` : options.host;
    console.log(`麻將沙盒：http://${host}:${port}/`);
    console.log(`開發版（直接載入 src/ 模組，改程式後重新整理即可）：http://${host}:${port}/dev.html`);
    console.log(`畫面預覽：http://${host}:${port}/preview.html`);
    if (options.overlay) console.log(`參考圖：${options.overlay} → /__overlay.png（只供校準）`);
  });
  const stop = () => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
