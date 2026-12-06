// @ts-check
/**
 * 牌局紀錄（NDJSON）。每一筆是一個可序列化物件：
 *   {t:'event', match, hand, seq, type, seat?, tile?, data?}
 *   {t:'decision', match, hand, seat, kind, action, by}
 *   {t:'handEnd', match, hand, result}
 *   {t:'matchEnd', match, scores}
 * 瀏覽器用 MemoryEventLog（可下載），Node 的命令列工具另外寫檔。
 */

/**
 * @typedef {Object} EventLog
 * @property {(record: Record<string, unknown>) => void} write
 * @property {() => void} [flush]
 */

export class NullEventLog {
  /** @param {Record<string, unknown>} _record */
  write(_record) {}
}

/** 保留最後 limit 筆。 */
export class MemoryEventLog {
  /** @param {{limit?: number}} [options] */
  constructor({ limit = 50000 } = {}) {
    this.limit = limit;
    /** @type {string[]} */
    this.lines = [];
    this.dropped = 0;
  }

  /** @param {Record<string, unknown>} record */
  write(record) {
    this.lines.push(JSON.stringify(record));
    if (this.lines.length > this.limit) {
      const extra = this.lines.length - this.limit;
      this.lines.splice(0, extra);
      this.dropped += extra;
    }
  }

  clear() {
    this.lines = [];
    this.dropped = 0;
  }

  toNdjson() {
    return this.lines.length ? `${this.lines.join('\n')}\n` : '';
  }

  get size() { return this.lines.length; }
}

/** 同時寫到多個紀錄器 */
export class TeeEventLog {
  /** @param {EventLog[]} logs */
  constructor(logs) { this.logs = logs; }
  /** @param {Record<string, unknown>} record */
  write(record) { for (const log of this.logs) log.write(record); }
  flush() { for (const log of this.logs) log.flush?.(); }
}
