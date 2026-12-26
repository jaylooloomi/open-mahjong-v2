// 自己的打法包成外部程序：用來證明走 mjai 介面和直接呼叫的結果完全一樣。
//   node scripts/riichi-lab/bench/own-bot.js basic
import { createBot } from '../../../src/ai/riichi/bots.js';
import { serve } from './client.js';
import { kindOfPai, paiOf, paiOfKind } from './mjai.js';
import { TableView } from './table-view.js';

const view = new TableView(), kind = process.argv[2] ?? 'basic';
let cut = null, bot = createBot(kind);

serve({
  // random 每一場重來，結果才不會跟先前打過哪些牌山有關
  onEvent: (e) => { if (e.type === 'start_game' && kind === 'random') bot = createBot(kind); view.on(e); },
  onRequest(possible) {
    if (cut) { const c = cut; cut = null; return c; }
    const me = view.players[view.id], ask = possible.some((a) => a.type === 'dahai') ? 'turn' : 'claim', of = (type) => possible.find((a) => a.type === type);
    const from = view.last?.seat, req = { kind: ask, seat: view.id, options: view.options(possible), tile: ask === 'turn' ? null : view.last?.tile, fromSeat: ask === 'turn' ? null : from };
    const a = bot.decide(view.obs(), req);
    switch (a.type) {
      case 'tsumo': case 'ron': return of('hora');
      case 'abort': return of('ryukyoku');
      case 'concealedKong': return possible.find((x) => x.type === 'ankan' && x.consumed.some((p) => p === paiOfKind(a.kind)));
      case 'addedKong': return possible.find((x) => x.type === 'kakan' && x.pai.replace('r', '') === paiOfKind(a.kind));
      case 'pong': return of('pon');
      case 'kong': return of('daiminkan');
      // 沒說用哪兩張（simple）就挑同一組的第一個：赤的在前，跟引擎一樣
      case 'chow': return possible.find((x) => x.type === 'chi' && (a.tiles ? a.tiles.map(paiOf).sort().join() === x.consumed.slice().sort().join() : Math.min(...[x.pai, ...x.consumed].map(kindOfPai)) === a.base));
      case 'discard': {
        const out = { type: 'dahai', actor: view.id, pai: paiOf(a.tile), tsumogiri: a.tile === me.drawn };
        if (!a.ready) return out;
        cut = out;
        return { type: 'reach', actor: view.id };
      }
      default: return { type: 'none' };
    }
  },
});
