// 混合打法：平常由我們的 standard 打，只有指定的幾類局面換 mortal 決定。用來量每一類值幾點。
// 比賽名稱 mix:<類別>[+類別]…，例如 mix:call、mix:near+far。五類不重疊，合起來就是全部的決定：
//   call   別人打牌（或加槓）時：吃、碰、槓、和
//   riichi 自己這巡、可以立直
//   threat 自己這巡、有人立直，或有副露的人聽牌率 25% 以上
//   near   自己這巡、場面平靜、打完兩向聽以內
//   far    自己這巡、場面平靜、離聽牌更遠
import { createBot } from '../../../../src/ai/riichi/bots.js';
import { readTable } from '../../../../src/ai/riichi/table.js';
import { shanten } from '../../../../src/core/riichi/shape.js';

export const KINDS = ['call', 'riichi', 'threat', 'near', 'far'];

/** 這次決定是哪一類；只看得到的資訊 */
export function kindOfDecision(obs, req) {
  if (req.kind !== 'turn') return 'call';
  if (req.options.some((o) => o.ready)) return 'riichi';
  const t = readTable(obs, req.seat);
  if (t.threats.some((o) => o.riichi || (o.open && o.p >= 0.25))) return 'threat';
  const c = Uint8Array.from(t.counts);
  let s = 9;
  for (let k = 0; k < 34; k++) if (c[k]) { c[k]--; s = Math.min(s, shanten(c, t.need)); c[k]++; }
  return s <= 2 ? 'near' : 'far';
}

export class MixBot {
  /** @param {any} teacher ExternalBot @param {string[]} kinds 換 teacher 決定的類別 */
  constructor(teacher, kinds) {
    for (const k of kinds) if (!KINDS.includes(k)) throw new RangeError(`沒有這一類：${k}`);
    this.teacher = teacher; this.kinds = new Set(kinds); this.own = createBot('standard');
  }
  get faults() { return this.teacher.faults; }
  set faults(x) { this.teacher.faults = x; }
  reset() { this.teacher.reset(); }
  decide(obs, req, match) { return this.kinds.has(kindOfDecision(obs, req)) ? this.teacher.decide(obs, req, match) : this.own.decide(obs, req); }
  close() { return this.teacher.close(); }
}
