// @ts-check
/**
 * 原創音效（audio/sfx.js）：每個都算得出來、不破表、可重現；幾個關鍵音效的長度與音域照影片量到的特徵。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE, peakOf, rmsOf } from '../../src/audio/dsp.js';
import { SOUND_NAMES, TSUMO_HIT, renderSound } from '../../src/audio/sfx.js';

const sounds = new Map(SOUND_NAMES.map((name) => [name, renderSound(name)]));
const get = (/** @type {import('../../src/audio/sfx.js').SoundName} */ name) => /** @type {Float32Array} */ (sounds.get(name));

/** Goertzel：某個頻率的能量 @param {Float32Array} x @param {number} f @param {number} [from] @param {number} [to] */
function power(x, f, from = 0, to = x.length) {
  const w = (2 * Math.PI * f) / SAMPLE_RATE;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = from; i < to; i++) {
    const s = x[i] + c * s1 - s2;
    s2 = s1;
    s1 = s;
  }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
}

/** 在 lo..hi 之間每 step Hz 找能量最大的頻率 @param {Float32Array} x */
function dominant(x, lo, hi, step = 2, from = 0, to = x.length) {
  let best = lo;
  let bestP = -1;
  for (let f = lo; f <= hi; f += step) {
    const p = power(x, f, from, to);
    if (p > bestP) {
      bestP = p;
      best = f;
    }
  }
  return best;
}

/** 頻譜重心（粗略：每 100 Hz 一格） @param {Float32Array} x */
function centroid(x, to = x.length) {
  let num = 0;
  let den = 0;
  for (let f = 100; f <= 12000; f += 100) {
    const p = power(x, f, 0, to);
    num += f * p;
    den += p;
  }
  return num / den;
}

/** 起音的次數（20 ms 一格的能量突然變大） @param {Float32Array} x */
function onsets(x) {
  const hop = Math.round(0.01 * SAMPLE_RATE);
  const e = [];
  for (let i = 0; i + hop <= x.length; i += hop) e.push(rmsOf(x, i, i + hop));
  let n = 0;
  for (let i = 2; i < e.length; i++) if (e[i] > 0.02 && e[i] > 2.2 * Math.max(e[i - 1], e[i - 2] * 0.5)) n++;
  return n;
}

test('每個音效都算得出來：沒有 NaN、不破表、不是靜音、最長 4.5 秒，而且每次一模一樣', () => {
  assert.ok(SOUND_NAMES.length >= 18);
  for (const name of SOUND_NAMES) {
    const s = get(name);
    assert.ok(s.every(Number.isFinite), `${name} 有 NaN`);
    const p = peakOf(s);
    assert.ok(p > 0.2 && p <= 0.96, `${name} 峰值 ${p}`);
    assert.ok(rmsOf(s) > 0.005, `${name} 太小聲`);
    assert.ok(s.length / SAMPLE_RATE <= 4.5, `${name} 太長`);
    assert.deepEqual(renderSound(name), s, `${name} 兩次算出來不一樣`);
  }
  assert.throws(() => renderSound(/** @type {any} */ ('nope')), /沒有這個音效/);
});

test('出牌的喀聲短促：九成能量在 60 ms 內，聲音偏高（像牌碰桌面）', () => {
  const s = get('discard');
  const total = rmsOf(s) ** 2 * s.length;
  const head = rmsOf(s, 0, Math.round(0.06 * SAMPLE_RATE)) ** 2 * Math.round(0.06 * SAMPLE_RATE);
  assert.ok(head / total > 0.9, `前 60 ms 佔 ${(head / total).toFixed(2)}`);
  assert.ok(centroid(s) > 1500, `重心 ${centroid(s).toFixed(0)} Hz`);
});

test('你摸牌後的「叮」：影片量到的 668 Hz 純音（沒有泛音），長約 0.6 秒', () => {
  const s = get('ding');
  const f = dominant(s, 300, 3000, 1, 0, Math.round(0.3 * SAMPLE_RATE));
  assert.ok(Math.abs(f - 668) <= 3, `主音 ${f} Hz`);
  const n = Math.round(0.3 * SAMPLE_RATE);
  assert.ok(power(s, 1336, 0, n) < 1e-4 * power(s, 668, 0, n), '沒有第二泛音');
  const at = (/** @type {number} */ t) => rmsOf(s, Math.round(t * SAMPLE_RATE), Math.round((t + 0.02) * SAMPLE_RATE));
  assert.ok(at(0.01) < 0.5 * at(0.1), '起音柔和（約 0.07 秒才到最大）');
  const drop = 20 * Math.log10(at(0.1) / at(0.45));
  assert.ok(drop > 6 && drop < 12, `0.45 秒時小了 ${drop.toFixed(1)} dB（影片約 9 dB）`);
  assert.ok(s.length / SAMPLE_RATE <= 0.65, '0.6 秒多就收完');
});

test('提示鈴是單一聲：4436 Hz 為主、2358 Hz 小約 6 dB，兩個分音一起起音', () => {
  const s = get('alert');
  const head = Math.round(0.1 * SAMPLE_RATE);
  assert.ok(Math.abs(dominant(s, 3500, 6000, 2, 0, head) - 4436) <= 4);
  assert.ok(Math.abs(dominant(s, 1000, 3400, 2, 0, head) - 2358) <= 4);
  const ratio = 10 * Math.log10(power(s, 4436, 0, head) / power(s, 2358, 0, head));
  assert.ok(ratio > 5 && ratio < 13, `高分音比低分音大 ${ratio.toFixed(1)} dB`);
  const first = Math.round(0.012 * SAMPLE_RATE);
  for (const f of [4436, 2358]) assert.ok(power(s, f, 0, first) > 0.02 * power(s, f, 0, head), `${f} Hz 一開始就響`);
});

test('自摸先一道高音刷聲，TSUMO_HIT 秒後的重擊以低音為主、尾巴夠長', () => {
  const t = get('tsumo');
  assert.ok(t.length / SAMPLE_RATE >= TSUMO_HIT + 1.5);
  const band = (/** @type {number[]} */ fs, /** @type {number} */ from) => fs.reduce((a, f) => a + power(t, f, from, from + 8000), 0);
  const LOW = [40, 60, 80, 100, 120, 150];
  const HIGH = [1000, 2000, 3000, 4000, 5000, 6000];
  assert.ok(band(HIGH, 0) > band(LOW, 0), '開頭的刷聲偏高音');
  const hit = Math.round(TSUMO_HIT * SAMPLE_RATE);
  assert.ok(band(LOW, hit) > band(HIGH, hit), '重擊低音比高音多');
  assert.ok(rmsOf(t, hit, hit + 3200) > 2 * rmsOf(t, hit - 3200, hit), '重擊那一刻音量猛然變大');
});

test('骰子是一連串碰撞、過場有一串鞭炮聲', () => {
  assert.ok(onsets(get('dice')) >= 5, `骰子 ${onsets(get('dice'))} 下`);
  assert.ok(onsets(get('fanfare')) >= 12, `鞭炮 ${onsets(get('fanfare'))} 下`);
  assert.ok(onsets(get('deal')) >= 3);
});
