// 參賽者名單。自己的打法直接呼叫；majiang-ai 走 versus.js；其他人每家一個 entrants/<名稱>.json：
//   { "name", "project", "url", "version", "license", "command", "args", "cwd"?, "env"?, "timeout"? }
// command、args、cwd、env 裡可以用 {node}、{bench}（這個資料夾）、{ext}（外部專案放的地方，不進 git）、{exe}（Windows 是 .exe）。
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rng } from '../../../src/core/rng.js';
import { BOT_KINDS, createBot } from '../../../src/ai/riichi/bots.js';
import { ExternalBot } from './external.js';
import { MixBot } from './teacher/mix.js';

const BENCH = dirname(fileURLToPath(import.meta.url));
export const EXT = resolve(process.env.RIICHI_EXT ?? join(BENCH, '../../../output/riichi-ext'));
const fill = (v) => String(v).replaceAll('{node}', process.execPath).replaceAll('{bench}', BENCH).replaceAll('{ext}', EXT).replaceAll('{exe}', process.platform === 'win32' ? '.exe' : '');

export const externalNames = () => readdirSync(join(BENCH, 'entrants')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

export function entrant(name) {
  if (name === 'majiang') return { name, kind: 'majiang' };
  if (BOT_KINDS.includes(name)) return { name, kind: 'own' };
  // standard:keep=true,keepNear=1 = 自己的打法改幾個參數
  const own = /^(\w+):(\w+=.*)$/.exec(name);
  if (own && BOT_KINDS.includes(own[1])) return { name, kind: 'own', bot: own[1], style: Object.fromEntries(own[2].split(',').map((x) => { const [k, v] = x.split('='); return [k, JSON.parse(v)]; })) };
  // mix:near+call = standard 打，這幾類局面換 mortal 決定（見 teacher/mix.js）
  if (name.startsWith('mix:')) return { ...entrant('mortal'), name, mix: name.slice(4).split('+').filter(Boolean) };
  let info;
  // own:basic = 自己的打法走外部程序的介面，驗證介面用
  if (name.startsWith('own:')) info = { name, command: '{node}', args: ['{bench}/own-bot.js', name.slice(4)] };
  else info = JSON.parse(readFileSync(join(BENCH, 'entrants', `${name}.json`), 'utf8'));
  return { ...info, name, kind: 'external' };
}

/** majiang-ai 回傳 null（versus.js 的約定） */
export function createAgent(e, { onFault = null } = {}) {
  if (e.kind === 'majiang') return null;
  if (e.kind === 'own') {
    const bot = createBot(e.bot ?? e.name, { style: e.style });
    // 亂打的每一場重新給種子：不然結果會跟這個程序先前打過哪些牌山有關
    if ((e.bot ?? e.name) === 'random') bot.reset = (seed) => { bot.rng = new Rng(seed); };
    return bot;
  }
  const bot = new ExternalBot({
    name: e.name, command: fill(e.command), args: (e.args ?? []).map(fill), cwd: e.cwd ? fill(e.cwd) : undefined, env: Object.fromEntries(Object.entries(e.env ?? {}).map(([k, v]) => [k, fill(v)])),
    timeout: e.timeout, firstTimeout: e.firstTimeout, onFault,
  });
  return e.mix ? new MixBot(bot, e.mix) : bot;
}
