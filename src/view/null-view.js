// @ts-check
/**
 * 無畫面模式的 ViewPort：什麼都不畫。needsFrames = false 讓 runtime 連 Frame 都不必組，
 * 牌局可以全速執行。只留下計數，方便測試確認有被呼叫。
 */

/** @typedef {import('../core/contracts.js').Frame} Frame */
/** @typedef {import('../core/contracts.js').GameEvent} GameEvent */

export class NullView {
  name = 'null';
  needsFrames = false;
  presents = 0;
  eventCount = 0;

  /**
   * @param {Frame|null} _frame
   * @param {GameEvent[]} [events]
   */
  present(_frame, events) {
    this.presents++;
    this.eventCount += events?.length ?? 0;
  }

  dispose() {}
}
