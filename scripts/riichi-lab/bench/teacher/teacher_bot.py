"""跟 adapters/mortal/mortal_bot.py 一樣回答，另外附上每個選項的評分 q（只供影子比對，不參加比賽）。"""
import json
import os
import sys
import traceback

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'adapters', 'mortal'))
from mortal_bot import load_engine, reorder  # noqa: E402

PAI = [f'{n}{s}' for s in 'mps' for n in range(1, 10)] + ['E', 'S', 'W', 'N', 'P', 'F', 'C', '5mr', '5pr', '5sr']
NAMES = PAI + ['reach', 'chi_low', 'chi_mid', 'chi_high', 'pon', 'kan', 'hora', 'ryukyoku', 'none']


def scores(meta):
    """q_values 只列合法的選項，順序跟 mask_bits 由低位到高位一樣"""
    if not meta or not meta.get('q_values'):
        return None
    legal = [i for i in range(len(NAMES)) if meta['mask_bits'] >> i & 1]
    return {NAMES[i]: round(q, 4) for i, q in zip(legal, meta['q_values'], strict=True)}


def main():
    engine = load_engine(*sys.argv[1:4], sys.argv[4:7])
    from libriichi.mjai import Bot
    bot, waiting, broken = None, [], None
    for line in sys.stdin:
        if not line.strip():
            continue
        e = json.loads(line)
        if e['type'] == 'start_game':
            bot, waiting, broken = Bot(engine, e['id']), [], None
        if e['type'] != 'request_action':
            waiting.append(e)
            continue
        events, waiting = reorder(waiting), []
        try:
            if any(x['type'] in ('start_game', 'start_kyoku') for x in events):
                broken = None
            if broken:
                raise RuntimeError(broken)
            reply = None
            for i, x in enumerate(events):
                reply = bot.react(json.dumps(x), can_act=i == len(events) - 1)
            reply = json.loads(reply) if reply else {'type': 'none', 'fill': 'Mortal 沒有選項'}
            reply['q'] = scores(reply.pop('meta', None))
        except Exception:
            broken = broken or traceback.format_exc()[-1200:]
            reply = {'type': 'error', 'message': broken}
        print(json.dumps({**reply, 'seq': e['seq']}, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
