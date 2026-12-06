// @ts-check
/**
 * 劇本重播：畫面是時間的純函式。frameAt(t) 回傳劇本（影片）第 t 秒的牌局與介面狀態，
 * 可以任意跳轉、暫停、逐格截圖比對。
 *
 * 牌局部分：引擎照劇本走（core/script.js），每一批動作後記下觀察狀態（以你的座位觀看）。
 * 介面部分由劇本的時間算出：
 *   - 出牌倒數：每一回合從摸牌（或吃碰槓）那一刻起算，四家都有；你有提示列時改成正中的鬧鐘
 *   - 出牌放大圈：打出後短暫出現在出牌那家旁邊；輪到你決定要不要吃碰時一直留著
 *   - 你的提示列：用 HumanController 算按鈕（跟真的打牌同一套），劇本寫了「取消」就收起
 *   - 吃碰槓聽的金字、自摸動畫、結算面板、全開看牌：依時間分段
 */
import { HandEngine } from '../core/engine.js';
import { Match } from '../core/match.js';
import { createRules } from '../core/rules.js';
import { ScriptCursor, cancelTimes, scriptMatchOptions } from '../core/script.js';
import { wallStacks } from '../core/wall.js';
import { HumanController, idleHumanUi } from './human.js';

/** @typedef {import('../core/contracts.js').Frame} Frame */
/** @typedef {import('../core/contracts.js').Observation} Observation */
/** @typedef {import('../core/contracts.js').GameEvent} GameEvent */
/** @typedef {import('../core/contracts.js').UiState} UiState */
/** @typedef {import('../core/script.js').HandScript} HandScript */

/** 影片量到的節奏（秒） */
export const REPLAY_TIMING = Object.freeze({
  turnSeconds: 5,        // 四家出牌倒數
  popSeconds: 0.3,       // 出牌放大圈停留
  calloutSeconds: 1.3,   // 吃碰槓聽的金字
  winGrab: 0.3,          // 自摸：按下後的綠光（影片 97.7–98.0）
  winText: 1.6,          // 自摸：「自摸」大字與拿牌（98.0–99.6）
  winPush: 0.6,          // 自摸：推倒整排牌（99.6–100.2）
  winCutIn: 2.55,        // 自摸：橫幅過場（100.2–102.75，101.3 白光一閃後贏家人物出現）
  settlementSeconds: 2.55,// 結算面板（102.75–105.3，之後全開看牌）
});

/**
 * 自摸後的分段：第 age 秒在哪一段、進入這一段多久。
 * @param {number} age 從胡牌那一刻起算的秒數
 * @returns {{stage: 'winGrab'|'winText'|'winPush'|'winCutIn'|'settlement'|'reveal', stageAge: number}}
 */
export function winPhase(age) {
  const T = REPLAY_TIMING;
  const stages = /** @type {const} */ ([['winGrab', T.winGrab], ['winText', T.winText], ['winPush', T.winPush], ['winCutIn', T.winCutIn], ['settlement', T.settlementSeconds]]);
  let start = 0;
  for (const [stage, length] of stages) {
    if (age < start + length) return { stage, stageAge: age - start };
    start += length;
  }
  return { stage: 'reveal', stageAge: age - start };
}

/**
 * @typedef {Object} Snapshot
 * @property {number} at
 * @property {Observation} obs
 * @property {GameEvent[]} events
 */

/** 不會自己走的時鐘：HumanController 只用來算按鈕，計時由重播依時間算 */
const frozenClock = Object.freeze({
  now: () => 0,
  setTimeout: () => 0,
  clearTimeout: () => {},
});

export class ReplayModel {
  /**
   * @param {HandScript & Record<string, any>} script
   * @param {{turnSeconds?: number, viewer?: number}} [options]
   */
  constructor(script, { turnSeconds = REPLAY_TIMING.turnSeconds, viewer = 0 } = {}) {
    this.script = script;
    this.turnSeconds = turnSeconds;
    this.viewer = viewer;
    this.start = script.source?.start ?? script.dealAt;
    this.end = script.source?.end ?? script.dealAt + 60;
    /** @type {Snapshot[]} */
    this.snapshots = [];
    /** 你按「取消」收起提示列的時間 */
    this.cancels = cancelTimes(script, viewer);
    /** @type {Observation|null} 配牌前（抓位、玩家資訊）的桌面 */
    this.preDeal = null;
    /** @type {number|null} 自摸／胡牌那一刻 */
    this.winAt = null;
    /** @type {number[][][]|null} 牌局結束時剩下的牌牆（全開看牌用） */
    this.revealWall = null;
    this.build();
  }

  /** @private */
  build() {
    const script = this.script;
    const rules = createRules(script.rules ?? {});
    const options = scriptMatchOptions(script);
    const match = new Match({ rules, seed: script.id, ...options });
    // 配牌前：同一副牌牆、還沒開始的牌局
    const idle = new HandEngine({
      rules, dealer: script.dealer, roundWind: script.roundWind ?? 0, seed: `${script.id}/pre`,
      wallOrder: options.wallOrders[0], dice: options.diceOrders[0], seatWinds: options.seatWinds,
    });
    const pre = idle.observe(this.viewer);
    const matchView = match.view();
    this.preDeal = {
      ...pre,
      seats: pre.seats.map((s) => ({ ...s, name: matchView.names[s.seat] ?? '', score: 0 })),
      match: { ...matchView, handNumber: 1, dealer: script.dealer },
    };
    const hand = match.startHand();
    const cursor = new ScriptCursor(script);
    this.snapshots.push({ at: script.dealAt, obs: match.observe(this.viewer), events: hand.drainEvents() });
    for (let guard = 0; hand.phase !== 'end'; guard++) {
      if (guard > 1000) throw new Error('劇本跑不完');
      const resolved = cursor.resolve(hand.pending(), (seat) => hand.players[seat].drawn);
      for (const r of resolved) hand.submit(r.seat, r.action);
      const at = Math.max(...resolved.map((r) => r.at));
      const events = hand.drainEvents();
      if (events.some((e) => e.type === 'win')) this.winAt = at;
      this.snapshots.push({ at, obs: match.observe(this.viewer), events });
    }
    this.match = match;
    const w = this.snapshots[this.snapshots.length - 1].obs.wall;
    if (w && w.head != null && w.tail != null && w.breakSeat != null && w.breakStack != null) {
      const tiles = hand.wall.tiles;
      this.revealWall = wallStacks(/** @type {Required<typeof w>} */ (w)).map((side) => side.map((st) => st.tiles.map((x) => tiles[x.wallIndex])));
    }
  }

  /** 第 t 秒時最後一個已發生的快照序號；配牌前回傳 -1 @param {number} t */
  indexAt(t) {
    let lo = 0;
    let hi = this.snapshots.length - 1;
    if (t < this.snapshots[0].at) return -1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.snapshots[mid].at <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /**
   * 第 t 秒的畫面資料。
   * @param {number} t
   * @returns {Frame}
   */
  frameAt(t) {
    const i = this.indexAt(t);
    if (i < 0) return { observation: /** @type {Observation} */ (this.preDeal), ui: this.baseUi(t, { stage: 'intro' }) };
    const snap = this.snapshots[i];
    const obs = snap.obs;
    const phase = this.winAt !== null && t >= this.winAt ? winPhase(t - this.winAt) : null;
    const ui = this.baseUi(t, { stage: phase ? phase.stage : 'play' });

    // 回合起點：這一批動作讓某家進入出牌回合
    const turnStart = this.turnStartOf(i);
    const human = obs.request && obs.request.seat === this.viewer ? obs.request : null;

    if (human && ui.stage === 'play') {
      const controller = new HumanController({ seat: this.viewer, clock: frozenClock, turnSeconds: 0, claimSeconds: 0 });
      controller.begin(obs, human, () => {});
      const cancelled = this.cancels.some((c) => c >= snap.at && c <= t);
      if (cancelled) controller.handleHit({ kind: 'button', button: 'cancel' });
      const h = controller.ui;
      ui.promptMode = h.promptMode;
      ui.buttons = { ...h.buttons };
      ui.selectableTiles = h.selectableTiles.slice();
      ui.readyStyle = this.readyStyleAt(snap.at);
      const left = this.secondsLeft(t, snap.at);
      if (left > 0) ui.timer = { seat: this.viewer, seconds: left };
      ui.turnTimer = left > 0 ? { seat: this.viewer, seconds: left } : null;
    } else if (obs.phase === 'turn' && ui.stage === 'play' && turnStart !== null) {
      const left = this.secondsLeft(t, turnStart);
      ui.turnTimer = left > 0 ? { seat: obs.turnSeat, seconds: left } : null;
    }

    // 出牌放大圈
    const lastDiscard = this.lastEvent(i, (e) => e.type === 'discard');
    if (lastDiscard && ui.stage === 'play') {
      const { event, at } = lastDiscard;
      const claimPrompt = human && human.kind !== 'turn';
      if (claimPrompt || t - at < REPLAY_TIMING.popSeconds) {
        ui.discardPop = { seat: /** @type {number} */ (event.seat), tile: /** @type {number} */ (event.tile), age: t - at };
      }
    }

    // 吃碰槓聽的金字
    const callout = this.lastEvent(i, (e) => ['pong', 'chow', 'kong', 'concealedKong', 'addedKong', 'ready'].includes(e.type));
    if (callout && t - callout.at < REPLAY_TIMING.calloutSeconds && ui.stage === 'play') {
      ui.callout = { seat: /** @type {number} */ (callout.event.seat), kind: callout.event.type, age: t - callout.at };
    }

    // 自摸之後
    if (phase && obs.result) {
      ui.winSequence = { age: t - /** @type {number} */ (this.winAt), stage: phase.stage, stageAge: phase.stageAge };
      if (phase.stage === 'settlement') ui.settlement = { result: obs.result, countdown: null };
      if (phase.stage === 'reveal') ui.revealWall = this.revealWall;
    }
    return { observation: obs, ui };
  }

  /** @private @param {number} t @param {number} start */
  secondsLeft(t, start) {
    return this.turnSeconds - Math.floor(Math.max(0, t - start));
  }

  /**
   * 第 i 個快照時正在出牌的那家，回合是從哪一刻開始的（第一手照劇本的 firstTurnAt）。
   * @private @param {number} i
   */
  turnStartOf(i) {
    const obs = this.snapshots[i].obs;
    if (obs.phase !== 'turn') return null;
    for (let j = i; j >= 0; j--) {
      const s = this.snapshots[j];
      if (s.obs.phase !== 'turn' || s.obs.turnSeat !== obs.turnSeat) break;
      const began = j === 0 || s.events.some((e) => (e.type === 'draw' && e.seat === obs.turnSeat) || ((e.type === 'pong' || e.type === 'chow') && e.seat === obs.turnSeat));
      if (began) return j === 0 ? (this.script.firstTurnAt ?? s.at) : s.at;
    }
    return this.snapshots[i].at;
  }

  /**
   * 你的「聽」提示列樣式：劇本有寫就照寫（影片前兩次是吃碰槓聽胡列、之後是補聽／補槓列）。
   * @private @param {number} at
   */
  readyStyleAt(at) {
    const prompts = /** @type {Array<[number, string, string]>|undefined} */ (this.script.prompts);
    const hit = prompts?.find(([pt]) => Math.abs(pt - at) < 0.35);
    return hit?.[2] === 'lateReady' ? 'lateReady' : 'ready';
  }

  /**
   * 第 i 個快照以前（含）最後一個符合條件的事件。
   * @private @param {number} i @param {(e: GameEvent) => boolean} test
   */
  lastEvent(i, test) {
    for (let j = i; j >= 0; j--) {
      const events = this.snapshots[j].events;
      for (let k = events.length - 1; k >= 0; k--) if (test(events[k])) return { event: events[k], at: this.snapshots[j].at };
    }
    return null;
  }

  /** @private @param {number} t @param {{stage:string}} extra @returns {UiState & Record<string, any>} */
  baseUi(t, extra) {
    const h = idleHumanUi();
    return {
      mode: 'rendered',
      selectedTile: null,
      hoverTile: null,
      promptMode: 'none',
      buttons: { ...h.buttons },
      variants: [],
      readyCandidates: [],
      selectableTiles: [],
      timer: null,
      autoPlay: false,
      showScoreboard: false,
      showSettings: false,
      settlement: null,
      toast: null,
      paused: false,
      speedLabel: '1×',
      discardAnimation: null,
      chat: { open: false, bubbles: [] },
      time: t,
      turnTimer: null,
      discardPop: null,
      callout: null,
      winSequence: null,
      readyStyle: 'ready',
      replay: { id: this.script.id, players: this.script.players, seatDraw: this.script.seatDraw ?? null, reward: Number(this.script.reward ?? 0) },
      ...extra,
    };
  }
}

/**
 * @typedef {Object} ReplayClock
 * @property {() => number} now                              毫秒
 * @property {(fn: () => void, ms: number) => unknown} setTimeout
 * @property {(handle: unknown) => void} clearTimeout
 */

/**
 * 照時間播放 ReplayModel：播放、暫停、跳轉、倍速。每一格都是 frameAt(目前秒數)，
 * 所以暫停在任何一秒、往回拖、逐格截圖，畫面都一樣。
 */
export class ReplayPlayer {
  /**
   * @param {{model: ReplayModel, view: {present: (frame: Frame, events?: GameEvent[]) => unknown}, clock: ReplayClock, fps?: number}} deps
   */
  constructor({ model, view, clock, fps = 30 }) {
    this.model = model;
    this.view = view;
    this.clock = clock;
    this.frameMs = 1000 / fps;
    this.time = model.start;
    this.rate = 1;
    this.playing = false;
    /** @type {{wall:number, time:number}|null} 開始播放那一刻的牆鐘與影片秒數 */
    this.anchor = null;
    /** @type {unknown} */
    this.handle = null;
    /** @type {Set<(player: ReplayPlayer) => void>} */
    this.listeners = new Set();
    this.disposed = false;
  }

  get start() { return this.model.start; }

  get end() { return this.model.end; }

  /** 目前秒數的畫面資料 */
  frame() {
    return this.model.frameAt(this.time);
  }

  play() {
    if (this.playing || this.disposed) return;
    if (this.time >= this.end) this.time = this.start;
    this.playing = true;
    this.anchor = { wall: this.clock.now(), time: this.time };
    this.render();
    this.schedule();
    this.notify();
  }

  pause() {
    if (!this.playing) return;
    this.advance();
    this.playing = false;
    this.anchor = null;
    this.cancel();
    this.render();
    this.notify();
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  /** 跳到第 t 秒（影片時間） @param {number} t */
  seek(t) {
    if (!Number.isFinite(t)) throw new RangeError('seek 需要秒數');
    this.time = Math.min(this.end, Math.max(this.start, t));
    if (this.playing) this.anchor = { wall: this.clock.now(), time: this.time };
    this.render();
    this.notify();
  }

  /** @param {number} rate */
  setRate(rate) {
    if (!(rate > 0)) throw new RangeError('倍速必須大於 0');
    this.advance();
    this.rate = rate;
    if (this.playing) this.anchor = { wall: this.clock.now(), time: this.time };
    this.notify();
  }

  /** @param {(player: ReplayPlayer) => void} cb @returns {() => void} */
  onChange(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  dispose() {
    this.playing = false;
    this.cancel();
    this.disposed = true;
    this.listeners.clear();
  }

  /** 牆鐘前進多少就把影片秒數往前推 @private */
  advance() {
    if (!this.playing || !this.anchor) return;
    const t = this.anchor.time + ((this.clock.now() - this.anchor.wall) / 1000) * this.rate;
    this.time = Math.min(this.end, t);
  }

  /** @private */
  tick() {
    this.handle = null;
    if (!this.playing || this.disposed) return;
    this.advance();
    this.render();
    if (this.time >= this.end) {
      this.playing = false;
      this.anchor = null;
      this.notify();
      return;
    }
    this.schedule();
    this.notify();
  }

  /** @private */
  schedule() {
    this.cancel();
    this.handle = this.clock.setTimeout(() => this.tick(), this.frameMs);
  }

  /** @private */
  cancel() {
    if (this.handle !== null) this.clock.clearTimeout(this.handle);
    this.handle = null;
  }

  /** @private */
  render() {
    if (this.disposed) return;
    this.view.present(this.frameAt(), []);
  }

  /** @private */
  frameAt() {
    return this.model.frameAt(this.time);
  }

  /** @private */
  notify() {
    for (const cb of [...this.listeners]) cb(this);
  }
}
