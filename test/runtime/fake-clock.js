// 測試用假時鐘（檔名不是 *.test.js，不會被當成測試執行）
export class FakeClock {
  constructor() {
    this.time = 0;
    this.nextId = 1;
    /** @type {Map<number, {at: number, fn: () => void}>} */
    this.timers = new Map();
  }

  now() { return this.time; }

  setTimeout(fn, ms) {
    const id = this.nextId++;
    this.timers.set(id, { at: this.time + Math.max(0, ms), fn });
    return id;
  }

  clearTimeout(id) { this.timers.delete(id); }

  /** 往前推進時間，依序執行到期的計時器（含執行中新排的） */
  advance(ms) {
    const end = this.time + ms;
    for (;;) {
      let next = null;
      for (const [id, t] of this.timers) if (t.at <= end && (!next || t.at < next.t.at || (t.at === next.t.at && id < next.id))) next = { id, t };
      if (!next) break;
      this.timers.delete(next.id);
      this.time = next.t.at;
      next.t.fn();
    }
    this.time = end;
  }

  get pending() { return this.timers.size; }
}

/** 等到條件成立（每次讓出一個巨集任務） */
export async function waitFor(predicate, limit = 20000) {
  for (let i = 0; i < limit; i++) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error('waitFor 逾時');
}
