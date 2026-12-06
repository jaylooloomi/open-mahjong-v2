// @ts-check
/**
 * 文字模式的 ViewPort：把牌局事件印成一行一行的中文紀錄（CLI 用 --view text）。
 *
 *   verbosity 0：只印開局、胡牌、流局、一將結束
 *   verbosity 1（預設）：再加上打牌、吃、碰、槓、聽牌——每個動作一行，整將全速跑也不會洗版
 *   verbosity 2：再加上配牌、摸牌、補花、放棄胡牌，且每局結束時印出整桌牌面
 *
 * 看不到的資訊不印：觀看者不是旁觀（viewer ≥ 0）時，別家的配牌、摸到的牌與暗槓牌種都會隱藏。
 */
import { LABELS, NAMES, WIND_NAMES, kindOf } from '../core/tiles.js';
import { roundLabel } from './scene.js';
import { relativePosition } from './layout.js';

/** @typedef {import('../core/contracts.js').Frame} Frame */
/** @typedef {import('../core/contracts.js').GameEvent} GameEvent */
/** @typedef {import('../core/contracts.js').MatchView} MatchView */
/** @typedef {{names?: string[], viewer?: number, match?: MatchView|null}} EventContext */

/** 各事件最少要多少 verbosity 才印。 */
export const EVENT_LEVEL = Object.freeze({
  handStart: 0, win: 0, exhaustiveDraw: 0, matchEnd: 0,
  discard: 1, chow: 1, pong: 1, kong: 1, concealedKong: 1, addedKong: 1, robKong: 1, ready: 1,
  deal: 2, draw: 2, flower: 2, pass: 2, settlement: 2,
});

const WIN_TITLES = Object.freeze({ tsumo: '自摸', ron: '胡', robKong: '搶槓胡', eightFlowers: '八仙過海', robFlower: '七搶一' });
const LOSER_VERBS = Object.freeze({ ron: '放槍', robKong: '被搶槓', robFlower: '被搶花' });
const POSITION_LABELS = Object.freeze(['下', '右', '上', '左']);

const fmt = (/** @type {number} */ n) => Math.round(n).toLocaleString('en-US');
const signed = (/** @type {number} */ n) => (n > 0 ? '+' : n < 0 ? '-' : '±') + fmt(Math.abs(n));
const tileText = (/** @type {number|undefined|null} */ id) => (id == null ? '?' : NAMES[kindOf(id)] ?? '?');

/** 順子名稱，例如 base = 三萬 → 「三四五萬」。 */
function runName(/** @type {number} */ base) {
  const names = [NAMES[base], NAMES[base + 1], NAMES[base + 2]];
  if (names.some((n) => !n)) return '?';
  return names.map((n) => n[0]).join('') + names[0].slice(1);
}

export class TextView {
  name = 'text';
  needsFrames = true;

  /**
   * @param {{write: (text: string) => void, verbosity?: number}} options  write 收到的每段文字都以換行結尾
   */
  constructor({ write, verbosity = 1 }) {
    if (typeof write !== 'function') throw new TypeError('TextView 需要 write(text)');
    this.write = write;
    this.verbosity = verbosity;
  }

  /**
   * @param {Frame|null} frame
   * @param {GameEvent[]} [events]
   */
  present(frame, events = []) {
    if (!events?.length) return;
    const ctx = contextOf(frame);
    for (const event of events) {
      const line = formatEvent(event, ctx, this.verbosity);
      if (line != null) this.write(`${line}\n`);
      if (this.verbosity >= 2 && frame && (event.type === 'win' || event.type === 'exhaustiveDraw')) {
        this.write(`${formatBoard(frame)}\n`);
      }
    }
  }

  dispose() {}
}

/** @param {Frame|null} frame @returns {EventContext} */
function contextOf(frame) {
  const obs = frame?.observation;
  return { names: obs?.match?.names, viewer: obs?.viewer ?? -1, match: obs?.match ?? null };
}

/**
 * 一個事件轉成一行文字；verbosity 不夠時回傳 null。
 * @param {GameEvent} event
 * @param {EventContext} [ctx]
 * @param {number} [verbosity]
 * @returns {string|null}
 */
export function formatEvent(event, ctx = {}, verbosity = 2) {
  const level = EVENT_LEVEL[/** @type {keyof typeof EVENT_LEVEL} */ (event.type)] ?? 2;
  if (level > verbosity) return null;
  const names = ctx.names ?? [];
  const viewer = ctx.viewer ?? -1;
  const nameOf = (/** @type {number|null|undefined} */ s) => (s == null ? '?' : names[s] || `座位${s}`);
  const canSee = (/** @type {number|undefined} */ s) => viewer < 0 || viewer === s;
  const d = /** @type {Record<string, any>} */ (event.data ?? {});
  const who = nameOf(event.seat);
  switch (event.type) {
    case 'handStart': {
      const m = ctx.match;
      const label = m ? `${roundLabel(m)} 第${m.handNumber}局` : `${WIND_NAMES[d.roundWind] ?? '?'}風`;
      const streak = d.dealerStreak > 0 ? `（連莊 ${d.dealerStreak}）` : '';
      return `── ${label}　莊家 ${nameOf(d.dealer)}${streak} ──`;
    }
    case 'deal':
      return canSee(event.seat) && Array.isArray(d.tiles)
        ? `${who} 配牌：${d.tiles.map((/** @type {number} */ id) => LABELS[kindOf(id)]).join(' ')}`
        : `${who} 配牌 ${Array.isArray(d.tiles) ? d.tiles.length : 16} 張`;
    case 'draw':
      return `${who} 摸${canSee(event.seat) ? ` ${tileText(event.tile)}` : '牌'}${d.fromBack ? '（補牌）' : ''}`;
    case 'flower':
      return `${who} 補花 ${tileText(event.tile)}`;
    case 'discard':
      return `${who} 打 ${tileText(event.tile)}${d.ready ? '（聽）' : ''}`;
    case 'ready':
      return `${who} 宣告${d.earth ? '地聽' : '聽牌'}`;
    case 'chow':
      return `${who} 吃 ${nameOf(d.from)} 的 ${tileText(event.tile)}（${typeof d.base === 'number' ? runName(d.base) : '?'}）`;
    case 'pong':
      return `${who} 碰 ${nameOf(d.from)} 的 ${tileText(event.tile)}`;
    case 'kong':
      return `${who} 槓 ${nameOf(d.from)} 的 ${tileText(event.tile)}`;
    case 'concealedKong':
      return `${who} 暗槓${canSee(event.seat) && typeof d.kind === 'number' ? ` ${NAMES[d.kind]}` : ''}`;
    case 'addedKong':
      return `${who} 加槓 ${typeof d.kind === 'number' ? NAMES[d.kind] : tileText(event.tile)}`;
    case 'robKong':
      return `${who} 搶 ${nameOf(d.from)} 的槓 ${tileText(event.tile)}`;
    case 'pass':
      return d.couldWin ? `${who} 放棄胡 ${tileText(event.tile)}` : `${who} 過`;
    case 'win': {
      const title = WIN_TITLES[/** @type {keyof typeof WIN_TITLES} */ (d.winType)] ?? '胡';
      const items = Array.isArray(d.items) && d.items.length
        ? `（${d.items.map((/** @type {{name:string, tai:number}} */ it) => `${it.name}${it.tai}`).join('、')}）`
        : '';
      const loser = d.loser != null ? `，${nameOf(d.loser)}${LOSER_VERBS[/** @type {keyof typeof LOSER_VERBS} */ (d.winType)] ?? '放槍'}` : '';
      const deltas = Array.isArray(d.deltas) ? `｜${d.deltas.map((/** @type {number} */ v, /** @type {number} */ s) => `${nameOf(s)} ${signed(v)}`).join('　')}` : '';
      return `★ ${who} ${title} ${tileText(event.tile)}，${d.tai ?? 0} 台${items}${loser}${deltas}`;
    }
    case 'exhaustiveDraw':
      return '★ 流局（牌摸到留牌為止，無人胡牌）';
    case 'settlement':
      return '結算完成';
    case 'matchEnd': {
      const scores = Array.isArray(d.scores) ? d.scores : ctx.match?.scores;
      return `═ 一將結束${Array.isArray(scores) ? `：${scores.map((/** @type {number} */ v, /** @type {number} */ s) => `${nameOf(s)} ${signed(v)}`).join('　')}` : ''} ═`;
    }
    default:
      return `${event.type}${event.seat != null ? ` ${who}` : ''}`;
  }
}

/**
 * 整桌牌面（多行文字，除錯或 verbosity 2 用）。看不到的暗手只印張數。
 * 牌河記號：[5m] = 被吃碰槓拿走，*9s = 宣告聽牌時打出。
 * @param {Frame} frame
 */
export function formatBoard(frame) {
  const obs = frame.observation;
  const m = obs.match;
  const names = m.names;
  const nameOf = (/** @type {number} */ s) => names[s] || `座位${s}`;
  const lines = [];
  const phase = { deal: '配牌', turn: '出牌', claim: '等吃碰', robKong: '等搶槓', end: '結束' }[obs.phase] ?? obs.phase;
  lines.push(`${roundLabel(m)} 第${m.handNumber}局｜莊 ${nameOf(m.dealer)}${m.dealerStreak ? ` 連${m.dealerStreak}` : ''}｜剩 ${obs.wall.drawable} 張（留 ${obs.wall.reserve}）｜${phase}・${nameOf(obs.turnSeat)}`);
  const order = [0, 1, 2, 3].map((p) => (obs.viewer < 0 ? p : (obs.viewer + p) % 4));
  for (const s of order) {
    const seat = obs.seats[s];
    if (!seat) continue;
    const pos = POSITION_LABELS[relativePosition(s, obs.viewer)];
    const tags = [seat.isDealer ? '莊' : '', seat.ready?.declared ? (seat.ready.earth ? '地聽' : '聽') : '', seat.autoPlay ? '代打' : ''].filter(Boolean).join(' ');
    const hand = Array.isArray(seat.hand)
      ? seat.hand.map((id) => LABELS[kindOf(id)]).join(' ') + (seat.drawn != null ? ` ＋${LABELS[kindOf(seat.drawn)]}` : '')
      : `×${seat.concealedCount}`;
    const melds = seat.melds.map((meld) => {
      const kind = meld.type === 'chow' ? '吃' : meld.type === 'pong' ? '碰' : meld.kong === 'concealed' ? '暗槓' : meld.kong === 'added' ? '加槓' : '槓';
      return `${kind}${meld.tiles.map((id) => (id == null ? '■' : LABELS[kindOf(id)])).join('')}`;
    });
    const parts = [`${pos} ${WIND_NAMES[seat.wind]} ${nameOf(s)} ${signed(m.scores[s] ?? 0)}${tags ? `（${tags}）` : ''}`, `手 ${hand}`];
    if (melds.length) parts.push(`副露 ${melds.join(' ')}`);
    if (seat.flowers.length) parts.push(`花 ${seat.flowers.map((id) => NAMES[kindOf(id)]).join('')}`);
    lines.push(parts.join('｜'));
    const river = seat.discards.map((dv) => {
      const label = LABELS[kindOf(dv.tile)];
      return dv.claimed ? `[${label}]` : dv.readyDeclared ? `*${label}` : label;
    });
    lines.push(`　 河 ${river.length ? river.join(' ') : '（無）'}`);
  }
  if (obs.request) lines.push(`可選：${obs.request.options.map(optionText).join('、')}`);
  return lines.join('\n');
}

/** @param {import('../core/contracts.js').Action} a */
function optionText(a) {
  switch (a.type) {
    case 'discard': return `打${LABELS[kindOf(a.tile)]}${a.ready ? '聽' : ''}`;
    case 'tsumo': return '自摸';
    case 'ron': return '胡';
    case 'pong': return '碰';
    case 'kong': return '槓';
    case 'chow': return `吃${runName(a.base)}`;
    case 'concealedKong': return `暗槓${NAMES[a.kind]}`;
    case 'addedKong': return `加槓${NAMES[a.kind]}`;
    case 'pass': return '過';
    default: return '?';
  }
}
