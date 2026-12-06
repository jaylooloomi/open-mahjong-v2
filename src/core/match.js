// @ts-check
/**
 * 一將（多局）管理：圈風、莊家輪替、連莊、累計輸贏與歷史。
 */
import { HandEngine } from './engine.js';
import { Rng } from './rng.js';
import { createRules } from './rules.js';

/** @typedef {import('./contracts.js').MatchView} MatchView */
/** @typedef {import('./contracts.js').Observation} Observation */

export const DEFAULT_NAMES = Object.freeze(['你', '下家', '對家', '上家']);

export class Match {
  /**
   * @param {Object} [options]
   * @param {import('./rules.js').Rules} [options.rules]
   * @param {string|number} [options.seed]
   * @param {string[]} [options.names]
   * @param {number|null} [options.startingDealer]  省略時依種子抓位
   * @param {number[][]} [options.wallOrders]  指定前幾局的牌牆順序（固定牌序重現局面用，見 wall.js）
   * @param {number[][]} [options.diceOrders]  指定前幾局開門的骰子
   * @param {number[]|null} [options.seatWinds]  固定門風（抓位決定，整將不變）；省略時莊家為東
   * @param {boolean} [options.drawStep]  打牌後先停在「等摸牌」，由執行環境決定何時摸
   */
  constructor({ rules = createRules(), seed = 'sandbox', names = [...DEFAULT_NAMES], startingDealer = null, wallOrders = [], diceOrders = [], seatWinds = null, drawStep = false } = {}) {
    this.rules = rules;
    this.seed = String(seed);
    this.names = names.slice(0, 4);
    if (startingDealer !== null && !(Number.isInteger(startingDealer) && startingDealer >= 0 && startingDealer < 4)) {
      throw new RangeError('startingDealer 必須是 0..3');
    }
    this.initialDealer = startingDealer ?? new Rng(`${this.seed}/seating`).int(4);
    this.wallOrders = wallOrders.map((order) => order.slice());
    this.diceOrders = diceOrders.map((dice) => dice.slice());
    this.seatWinds = seatWinds ? seatWinds.slice() : null;
    this.drawStep = !!drawStep;
    this.dealer = this.initialDealer;
    this.dealerStreak = 0;
    this.roundWind = 0;
    this.roundHand = 0;
    this.handNumber = 0;
    this.scores = [0, 0, 0, 0];
    /** 扣掉抽成後的累計（畫面上的「幣」用這個） */
    this.netScores = [0, 0, 0, 0];
    /** @type {import('./contracts.js').HistoryEntry[]} */
    this.history = [];
    this.over = false;
    /** @type {HandEngine|null} */
    this.hand = null;
    this.handFinished = false;
    /** @type {{roundWind:number, roundHand:number, dealer:number, dealerStreak:number}|null} */
    this.current = null;
  }

  /**
   * 開始下一局。
   * @param {{wallOrder?: number[]|null, dice?: number[]|null}} [options]
   */
  startHand(options = {}) {
    if (this.over) throw new Error('這一將已經結束');
    if (this.hand && !this.handFinished) throw new Error('上一局還沒結算');
    this.handNumber++;
    this.handFinished = false;
    this.current = { roundWind: this.roundWind, roundHand: this.roundHand, dealer: this.dealer, dealerStreak: this.dealerStreak };
    this.hand = new HandEngine({
      rules: this.rules,
      dealer: this.dealer,
      roundWind: this.roundWind,
      dealerStreak: this.dealerStreak,
      seed: `${this.seed}/hand-${this.handNumber}`,
      wallOrder: options.wallOrder ?? this.wallOrders[this.handNumber - 1] ?? null,
      dice: options.dice ?? this.diceOrders[this.handNumber - 1] ?? null,
      seatWinds: this.seatWinds,
      drawStep: this.drawStep,
    });
    this.hand.start();
    return this.hand;
  }

  /** 結算目前這一局並輪莊。 */
  finishHand() {
    const hand = this.hand;
    if (!hand || hand.phase !== 'end' || !hand.result) throw new Error('這一局還沒結束');
    if (this.handFinished) throw new Error('這一局已經結算過');
    const result = hand.result;
    for (let s = 0; s < 4; s++) {
      this.scores[s] += result.deltas[s];
      this.netScores[s] += result.netDeltas[s];
    }
    this.history.push({
      handNumber: this.handNumber,
      roundWind: this.roundWind,
      roundHand: this.roundHand,
      dealer: this.dealer,
      dealerStreak: this.dealerStreak,
      type: result.type,
      winner: result.winner,
      loser: result.loser,
      winType: result.winType,
      tai: result.tai,
      deltas: result.deltas.slice(),
      netDeltas: result.netDeltas.slice(),
    });
    this.handFinished = true;

    const dealerKeeps = result.type === 'draw' || result.winner === this.dealer;
    if (dealerKeeps && this.dealerStreak < this.rules.maxDealerStreak) {
      this.dealerStreak++;
    } else {
      this.dealer = (this.dealer + 1) % 4;
      this.dealerStreak = 0;
      this.roundHand++;
      if (this.roundHand === 4) {
        this.roundHand = 0;
        this.roundWind++;
        if (this.roundWind >= this.rules.rounds) this.over = true;
      }
    }
    return result;
  }

  /**
   * 一將資訊。局面欄位（圈風、局序、莊家、連莊）描述畫面上這一局；
   * 結算後到下一局開始前仍顯示剛結束的那一局。
   * @returns {MatchView}
   */
  view() {
    const shown = this.current ?? { roundWind: this.roundWind, roundHand: this.roundHand, dealer: this.dealer, dealerStreak: this.dealerStreak };
    return {
      names: this.names.slice(),
      scores: this.scores.slice(),
      netScores: this.netScores.slice(),
      startingChips: this.rules.startingChips,
      handNumber: this.handNumber,
      roundWind: shown.roundWind,
      roundHand: shown.roundHand,
      dealer: shown.dealer,
      dealerStreak: shown.dealerStreak,
      base: this.rules.base,
      perTai: this.rules.perTai,
      roundsTotal: this.rules.rounds,
      over: this.over,
      seed: this.seed,
      history: this.history.map((h) => ({ ...h, deltas: h.deltas.slice(), netDeltas: h.netDeltas.slice() })),
    };
  }

  /**
   * 某座位看到的完整狀態（含一將資訊）。
   * @param {number} [viewer]
   * @returns {Observation}
   */
  observe(viewer = -1) {
    if (!this.hand) throw new Error('尚未開局');
    const base = this.hand.observe(viewer);
    const match = this.view();
    const seats = base.seats.map((s) => ({ ...s, name: this.names[s.seat] ?? `座位${s.seat}`, score: this.scores[s.seat] }));
    return { ...base, seats, match };
  }
}
