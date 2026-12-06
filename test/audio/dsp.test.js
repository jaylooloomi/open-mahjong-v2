// @ts-check
/**
 * 合成工具（audio/dsp.js）：撥弦的音準、濾波的頻率響應、衰減模態、殘響穩定、WAV 檔頭、雜訊可重現。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE, biquad, buffer, encodeWav, fmBell, hz, limit, mixInto, mode, noise, osc, peakOf, pluck, reverb, rmsOf } from '../../src/audio/dsp.js';

/**
 * 用自相關找基頻（拋物線內插到小數點下的延遲）。
 * @param {Float32Array} x @param {number} lo 最低 Hz @param {number} hi 最高 Hz
 */
export function pitchOf(x, lo = 60, hi = 2000) {
  const sr = SAMPLE_RATE;
  const minLag = Math.floor(sr / hi);
  const maxLag = Math.ceil(sr / lo);
  const n = Math.min(x.length - maxLag - 2, 8192);
  /** @param {number} lag */
  const r = (lag) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += x[i] * x[i + lag];
    return s;
  };
  const vals = [];
  for (let lag = 0; lag <= maxLag + 1; lag++) vals.push(lag >= minLag - 1 ? r(lag) : 0);
  // 第一個夠高的峰（避開泛音的倍數延遲）
  const top = Math.max(...vals.slice(minLag, maxLag + 1));
  let best = minLag;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (vals[lag] >= 0.9 * top && vals[lag] >= vals[lag - 1] && vals[lag] >= vals[lag + 1]) {
      best = lag;
      break;
    }
  }
  const a = vals[best - 1];
  const b = vals[best];
  const c = vals[best + 1];
  const shift = (a - c) / (2 * (a - 2 * b + c));
  return sr / (best + (Number.isFinite(shift) ? shift : 0));
}

const cents = (/** @type {number} */ f, /** @type {number} */ ref) => 1200 * Math.log2(f / ref);

test('撥弦的音準：古箏主旋律的音域（D4–D6）每個音都準到 ±3 音分', () => {
  for (const midi of [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86]) {
    const f = hz(midi);
    const tone = pluck(f, 0.6, { sustain: 1.5, seed: `t${midi}` });
    const got = pitchOf(tone.subarray(1600), f * 0.7, f * 1.4);
    assert.ok(Math.abs(cents(got, f)) < 3, `MIDI ${midi}：${f.toFixed(2)} Hz 量到 ${got.toFixed(2)} Hz（${cents(got, f).toFixed(1)} 音分）`);
  }
});

test('撥弦會衰減：sustain 秒後比開頭小 40 dB 以上，而且開頭不會破表', () => {
  const tone = pluck(hz(69), 2.0, { sustain: 1.0 });
  const head = rmsOf(tone, 0, 3200);
  const tail = rmsOf(tone, 32000, 35200);
  assert.ok(20 * Math.log10(head / tail) > 40, `衰減 ${(20 * Math.log10(head / tail)).toFixed(1)} dB`);
  assert.ok(peakOf(tone) <= 1.5);
});

test('低通濾波：1 kHz 截止時 200 Hz 幾乎不變，6 kHz 衰減 25 dB 以上；帶通掃頻不會發散', () => {
  const low = biquad(osc(0.5, 200), { type: 'lowpass', freq: 1000 });
  const high = biquad(osc(0.5, 6000), { type: 'lowpass', freq: 1000 });
  const ref = rmsOf(osc(0.5, 200), 3200);
  assert.ok(Math.abs(20 * Math.log10(rmsOf(low, 3200) / ref)) < 0.5);
  assert.ok(20 * Math.log10(rmsOf(high, 3200) / ref) < -25);
  const sweep = biquad(noise(1, 'sweep'), { type: 'bandpass', freq: (t) => 300 * 20 ** t, q: 4 });
  assert.ok(sweep.every(Number.isFinite) && peakOf(sweep) < 2);
});

test('衰減模態：頻率準確、時間常數 tau 後剩 1/e', () => {
  const m = mode(0.2, 1000, 0.02);
  let crossings = 0;
  for (let i = 1; i < 3200; i++) if (m[i - 1] < 0 && m[i] >= 0) crossings++;
  assert.ok(Math.abs(crossings - 100) <= 1, `0.1 秒內上穿零點 ${crossings} 次`);
  const peakNear = (/** @type {number} */ t) => peakOf(m.subarray(Math.round(t * SAMPLE_RATE), Math.round(t * SAMPLE_RATE) + 40));
  assert.ok(Math.abs(peakNear(0.02) / peakNear(0) - Math.exp(-1)) < 0.05);
});

test('FM 鈴聲與殘響：輸入結束後殘響還有尾巴，而且不會發散', () => {
  const bell = fmBell(880, 0.3, { decay: 0.05 });
  const left = buffer(0.5);
  mixInto(left, bell);
  const [l, r] = reverb(left, left.slice(), { room: 0.8, wet: 0.3, tail: 1.5 });
  assert.equal(l.length, Math.round(2.0 * SAMPLE_RATE));
  assert.ok(rmsOf(l, Math.round(0.6 * SAMPLE_RATE), Math.round(0.9 * SAMPLE_RATE)) > 1e-4, '有殘響尾巴');
  assert.ok(peakOf(l) < 2 && peakOf(r) < 2 && l.every(Number.isFinite));
  assert.ok(rmsOf(l, l.length - 3200) < rmsOf(l, 16000, 19200), '尾巴會慢慢變小');
});

test('雜訊可重現、範圍在 −1..1；WAV 檔頭正確', () => {
  const a = noise(0.1, 'x');
  const b = noise(0.1, 'x');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, noise(0.1, 'y'));
  assert.ok(a.every((v) => v >= -1 && v <= 1));
  const wav = encodeWav([new Float32Array([0, 0.5, -0.5, 1]), new Float32Array([0, -1, 0.25, 0])]);
  const v = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.subarray(8, 12)), 'WAVE');
  assert.equal(v.getUint16(22, true), 2);
  assert.equal(v.getUint32(24, true), SAMPLE_RATE);
  assert.equal(v.getUint32(40, true), 4 * 2 * 2);
  assert.equal(v.getInt16(44 + 2 * 2, true), Math.round(0.5 * 32767));
  assert.equal(wav.length, 44 + 16);
});

test('前瞻限制器：尖峰壓到上限以下、離尖峰遠的地方不動；循環模式在接縫前就先降', () => {
  const sr = SAMPLE_RATE;
  const make = () => {
    const x = osc(1, 440);
    for (let i = 0; i < x.length; i++) x[i] *= 0.2;
    return x;
  };
  const x = make();
  x[16000] = 1;
  const y = make();
  limit([x, y], { ceiling: 0.5 });
  assert.ok(peakOf(x) <= 0.5 + 1e-6, `峰值 ${peakOf(x)}`);
  const ref = make();
  for (const i of [100, 8000, 15600]) assert.ok(Math.abs(x[i] - ref[i]) < 1e-6, `尖峰前 ${i} 格沒被動到（只往前看 5 ms）`);
  assert.ok(Math.abs(y[16000]) < Math.abs(ref[16000]) * 0.6 + 1e-6, '兩個聲道一起降');
  assert.ok(rmsOf(x, 16000 + 0.05 * sr, 16000 + 0.06 * sr) < rmsOf(ref, 16000 + 0.05 * sr, 16000 + 0.06 * sr), '放開是慢慢回來的');
  assert.ok(rmsOf(x, 16000 + 0.4 * sr, 16000 + 0.4 * sr + 320) > 0.99 * rmsOf(ref, 16000 + 0.4 * sr, 16000 + 0.4 * sr + 320), '0.4 秒後幾乎回到原樣');

  // 循環：尖峰在第 0 格，前一圈的最後幾毫秒就該先降下來
  const c = make();
  c[0] = 1;
  limit([c], { ceiling: 0.5, loop: true });
  assert.ok(peakOf(c) <= 0.5 + 1e-6);
  const r0 = make();
  const tail = c.length - 40;
  assert.ok(Math.abs(c[tail]) < Math.abs(r0[tail]) || Math.abs(r0[tail]) < 1e-3, '接縫前就開始降');
  assert.ok(rmsOf(c, 0.5 * sr, 0.6 * sr) > 0.99 * rmsOf(r0, 0.5 * sr, 0.6 * sr), '中間不動');
});
