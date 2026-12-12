// @ts-check
/**
 * 模擬（看四家手牌時用）：四家暗手都知道，唯一不知道的是牌牆順序。把這一局複製一份、
 * 牌牆裡還沒摸的牌重新洗過，用很快的簡單打法打到結束，看自己輸贏多少。
 * 同一組洗牌對每個候選都用一次（共同隨機數），比較才不會被運氣蓋過。
 */
import { HandEngine } from '../core/engine.js';
import { shanten, waitingKinds } from '../core/analysis.js';
import { countsOfIds, kindOf } from '../core/tiles.js';

/** @typedef {import('../core/contracts.js').Action} Action */
/** @typedef {import('../core/contracts.js').DecisionRequest} DecisionRequest */

/**
 * 複製一局，牌牆裡還沒摸的牌（含嶺上）用 rng 重新洗。原本那一局不受影響。
 * @param {HandEngine} engine @param {{shuffle: <T>(a: T[]) => T[]}} rng @returns {HandEngine}
 */
export function forkHand(engine, rng) {
  const copy = /** @type {HandEngine} */ (Object.create(HandEngine.prototype));
  Object.assign(copy, structuredClone({ ...engine, events: [] }));
  // 模擬不留事件
  copy.emit = () => {};
  const { tiles, head, tail } = copy.wall;
  const rest = rng.shuffle(tiles.slice(head, tail));
  for (let i = 0; i < rest.length; i++) tiles[head + i] = rest[i];
  return copy;
}

/** 牌跟手上其他牌的連結（越小越先丟） @param {Uint8Array} c @param {number} k */
function link(c, k) {
  let v = c[k] * 3;
  if (k < 27) {
    const r = k % 9;
    for (const d of [-2, -1, 1, 2]) if (r + d >= 0 && r + d <= 8 && c[k + d]) v += Math.abs(d) === 1 ? 2 : 1;
  }
  return v;
}

/** @type {WeakMap<object, Array<{key:string, waits:number[]}|undefined>>} */
const waitCache = new WeakMap();

/** 某家現在聽的牌（手牌沒變就沿用上次算的） @param {HandEngine} e @param {HandEngine['players'][number]} p */
function waitsOf(e, p) {
  let cache = waitCache.get(e);
  if (!cache) waitCache.set(e, (cache = []));
  const key = `${p.discardCount}/${p.melds.length}/${p.hand.length}`;
  const hit = cache[p.seat];
  if (hit && hit.key === key) return hit.waits;
  const waits = waitingKinds(countsOfIds(p.hand), 5 - p.melds.length);
  cache[p.seat] = { key, waits };
  return waits;
}

/**
 * 快速打法（模擬用）：能胡就胡，不宣告、不暗槓加槓；claims 時吃碰槓會讓向聽數變少就吃碰。
 * 打牌只看向聽數，同向聽時不打別家正在聽的牌、再丟跟手牌連結最少的。
 * @param {HandEngine} e @param {DecisionRequest} req @param {boolean} [claims] @returns {Action}
 */
export function quickAction(e, req, claims = false) {
  const win = req.options.find((o) => o.type === 'tsumo' || o.type === 'ron');
  if (win) return win;
  if (req.kind === 'draw') return { type: 'draw' };
  if (req.kind === 'claim' && claims) return quickClaim(e, req);
  if (req.kind !== 'turn') return { type: 'pass' };
  const plain = /** @type {Array<{type:'discard', tile:number}>} */ (req.options.filter((o) => o.type === 'discard' && !o.ready));
  if (plain.length === 1) return plain[0];
  const p = e.players[req.seat];
  const ids = p.drawn !== null ? [...p.hand, p.drawn] : p.hand;
  const counts = countsOfIds(ids);
  const need = 5 - p.melds.length;
  /** @type {Set<number>} */
  const feeds = new Set();
  for (const o of e.players) {
    if (o.seat === req.seat) continue;
    for (const k of waitsOf(e, o)) feeds.add(k);
  }
  // 手上 3*need+2 張時 shanten 就是打完一張後最好的向聽：照連結由少到多試，第一張不變差、也不放槍的就打
  const target = shanten(counts, need);
  /** @type {Map<number, {type:'discard', tile:number}>} */
  const byKind = new Map();
  for (const o of plain) if (!byKind.has(kindOf(o.tile))) byKind.set(kindOf(o.tile), o);
  const order = [...byKind.keys()].sort((a, b) => link(counts, a) - link(counts, b));
  /** @type {{type:'discard', tile:number}|null} */
  let fallback = null;
  for (const k of order) {
    counts[k]--;
    const s = shanten(counts, need);
    counts[k]++;
    if (s > target) continue;
    if (!feeds.has(k)) return /** @type {Action} */ (byKind.get(k));
    fallback ??= byKind.get(k) ?? null;
  }
  // 不變差的都會放槍：改打不放槍裡連結最少的，真的沒有才放槍
  const safe = order.find((k) => !feeds.has(k));
  return /** @type {Action} */ (safe !== undefined ? byKind.get(safe) : fallback ?? byKind.get(order[0]));
}

/** 吃碰槓讓向聽數變少就做（選變最少的） @param {HandEngine} e @param {DecisionRequest} req @returns {Action} */
function quickClaim(e, req) {
  const p = e.players[req.seat];
  const counts = countsOfIds(p.hand);
  const need = 5 - p.melds.length;
  const tile = kindOf(/** @type {number} */ (req.tile));
  let best = shanten(counts, need);
  /** @type {Action} */
  let pick = { type: 'pass' };
  for (const o of req.options) {
    /** @type {number[]} */
    let used;
    if (o.type === 'pong') used = [tile, tile];
    else if (o.type === 'kong') used = [tile, tile, tile];
    else if (o.type === 'chow') used = [o.base, o.base + 1, o.base + 2].filter((k) => k !== tile);
    else continue;
    for (const k of used) counts[k]--;
    const s = shanten(counts, need - 1);
    for (const k of used) counts[k]++;
    if (s < best) {
      best = s;
      pick = o;
    }
  }
  return pick;
}

/**
 * 看四家手牌的觀察：四家暗手都翻開。
 * @param {HandEngine} e @param {number} seat @param {import('../core/contracts.js').Observation} [open] 已經算好的 observe(-1)
 */
export function peekObservation(e, seat, open = e.observe(-1)) {
  const obs = e.observe(seat);
  obs.seats.forEach((s, i) => {
    s.hand = open.seats[i].hand;
    s.drawn = open.seats[i].drawn;
    s.melds = open.seats[i].melds;
  });
  return { ...obs, match: /** @type {any} */ ({ roundWind: e.roundWind }) };
}

/**
 * 從現在的局面打到結束，回傳每家的輸贏。給 agents 時四家照那些電腦（看四家手牌）打；
 * 不給時用快速打法（不宣告聽牌，claims 時也吃碰）。
 * @param {HandEngine} e
 * @param {{claims?: boolean, limit?: number, agents?: Array<{decide: (obs: any, req: DecisionRequest) => Action}>|null}} [options]
 * @returns {number[]}
 */
export function playOut(e, { claims = false, limit = 2000, agents = null } = {}) {
  if (!agents) e.rules = { ...e.rules, allowReady: false };
  for (let step = 0; e.phase !== 'end'; step++) {
    if (step > limit) throw new Error('模擬步數過多');
    const requests = e.pending();
    const open = agents && requests.some((req) => req.kind !== 'draw') ? e.observe(-1) : undefined;
    const actions = requests.map((req) => (agents && req.kind !== 'draw' ? agents[req.seat].decide(peekObservation(e, req.seat, open), req) : quickAction(e, req, claims)));
    requests.forEach((req, i) => e.submit(req.seat, actions[i]));
  }
  return /** @type {NonNullable<HandEngine['result']>} */ (e.result).deltas;
}
