// @ts-check
/**
 * 原創配樂（audio/music.js）：樂譜本身（每小節拍數、只用五聲音階）與算出來的聲音（長度、音量、調性、循環接縫），
 * 兩層（旋律層／節奏層）的頻段比例與峰均比對照影片第一局空檔裡量到的配樂。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE, hz, peakOf, rmsOf } from '../../src/audio/dsp.js';
import { CHORDS, FORM, THEME, fullMix, fullSecondsOf, loopSecondsOf, midiOf, parseBar, renderTheme } from '../../src/audio/music.js';

/** D 宮五聲音階的音級：D E F# A B */
const PENTATONIC = new Set([2, 4, 6, 9, 11]);
const theme = renderTheme();
const full = fullMix(theme);

/** 原地 FFT（長度 2 的次方） @param {Float64Array} re @param {Float64Array} im */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const vr = re[b] * wr - im[b] * wi;
        const vi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - vr;
        im[b] = im[a] - vi;
        re[a] += vr;
        im[a] += vi;
      }
    }
  }
}

const BANDS = [[20, 11000], [20, 120], [120, 300], [300, 2000], [2000, 6000], [6000, 11000]];

/** 各頻段的能量（dB，相對全頻）：8192 點、漢寧窗、隔段取 @param {import('../../src/audio/music.js').Stem} stem */
function profileOf(stem) {
  const N = 8192;
  const acc = BANDS.map(() => 0);
  for (let s = 0; s + N <= stem.left.length; s += 2 * N) {
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = ((stem.left[s + i] + stem.right[s + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    fft(re, im);
    BANDS.forEach(([lo, hi], b) => {
      for (let k = Math.ceil((lo * N) / SAMPLE_RATE); k < Math.min(N / 2, (hi * N) / SAMPLE_RATE); k++) acc[b] += re[k] * re[k] + im[k] * im[k];
    });
  }
  const db = acc.map((v) => 10 * Math.log10(v));
  return db.map((v) => v - db[0]);
}

test('音名換算：C4 = 60、A4 = 69、F#5 = 78、Bb3 = 58', () => {
  assert.equal(midiOf('C4'), 60);
  assert.equal(midiOf('A4'), 69);
  assert.equal(midiOf('F#5'), 78);
  assert.equal(midiOf('Bb3'), 58);
  assert.throws(() => midiOf('H2'), /看不懂/);
});

test('樂譜：16 小節、每小節剛好 8 個八分音符，每小節一個和弦', () => {
  assert.equal(THEME.lead.length, 16);
  assert.equal(THEME.chords.length, THEME.lead.length);
  THEME.lead.forEach((bar, i) => {
    const notes = parseBar(bar);
    const total = notes.reduce((a, n) => a + n.length, 0);
    assert.equal(total, 8, `第 ${i + 1} 小節是 ${total} 個八分音符`);
  });
  for (const name of THEME.chords) assert.ok(CHORDS[name], `沒有和弦 ${name}`);
});

test('旋律、刮奏、和弦全部只用五聲音階（D E F# A B）', () => {
  const pcs = [
    ...THEME.lead.flatMap((bar) => parseBar(bar).map((n) => n.midi).filter((m) => m != null)),
    ...THEME.glissando.map(midiOf),
    ...Object.values(CHORDS).flatMap((c) => [...c.bass, ...c.arp, ...c.pad]),
  ].map((m) => /** @type {number} */ (m) % 12);
  assert.ok(pcs.length > 100);
  for (const pc of pcs) assert.ok(PENTATONIC.has(pc), `音級 ${pc} 不在五聲音階`);
});

test('算出來的長度是 16 小節 × 126 BPM（約 30.5 秒），兩層一樣長，相加的峰值 0.85、音量有控制', () => {
  assert.equal(THEME.bpm, 126);
  assert.ok(Math.abs(loopSecondsOf(THEME) - 30.476) < 0.001);
  const n = Math.round(loopSecondsOf(THEME) * SAMPLE_RATE);
  for (const ch of [theme.melody.left, theme.melody.right, theme.rhythm.left, theme.rhythm.right]) {
    assert.equal(ch.length, n);
    assert.ok(ch.every(Number.isFinite));
  }
  assert.ok(Math.abs(Math.max(peakOf(full.left), peakOf(full.right)) - 0.85) < 1e-6);
  const rms = rmsOf(full.left);
  assert.ok(rms > 0.08 && rms < 0.25, `RMS ${rms.toFixed(3)}`);
  assert.ok(Math.abs(rmsOf(full.left) - rmsOf(full.right)) / rms < 0.25, '左右聲道大致平衡');
});

test('段落：完整編制 114 拍（126 BPM 約 54.29 秒），之後只剩旋律層、整體小約 5 dB（影片 4.8 dB）', () => {
  assert.equal(FORM.fullBeats, 114);
  assert.ok(Math.abs(fullSecondsOf() - 54.286) < 0.001);
  const drop = 20 * Math.log10(rmsOf(theme.melody.left) / rmsOf(full.left));
  assert.ok(drop < -3.5 && drop > -6.5, `輕柔段小了 ${drop.toFixed(1)} dB`);
});

test('頻段比例對照影片空檔裡的配樂（相對全頻，±3 dB；輕柔段 6 kHz 以上只要求不超過影片）', () => {
  // 影片第一局：完整編制（20.17–74.45 秒）與輕柔段（74.45 秒後）空檔的中位數，scratchpad 的 music_level.py 量的
  const VIDEO = {
    full: [0, -3.9, -5.4, -7.5, -15.9, -19.6],
    light: [0, -4.3, -10.0, -4.4, -16.8, -23.7],
  };
  for (const [name, stem] of /** @type {const} */ ([['full', full], ['light', theme.melody]])) {
    const ours = profileOf(stem);
    for (let b = 1; b < BANDS.length; b++) {
      const diff = ours[b] - VIDEO[name][b];
      const ok = name === 'light' && b === BANDS.length - 1 ? diff < 3 : Math.abs(diff) <= 3;
      assert.ok(ok, `${name} ${BANDS[b].join('–')} Hz：我們 ${ours[b].toFixed(1)}、影片 ${VIDEO[name][b]}`);
    }
  }
});

test('峰均比接近影片的配樂（影片空檔約 10–11.5 dB）：撥弦與鼓的尖峰有壓過', () => {
  for (const [name, ch, max] of /** @type {const} */ ([['完整', full.right, 15.5], ['輕柔', theme.melody.left, 12.5]])) {
    const crest = 20 * Math.log10(peakOf(ch) / rmsOf(ch));
    assert.ok(crest < max, `${name}段峰均比 ${crest.toFixed(1)} dB`);
  }
});

test('聽起來在調上：五聲音階的音比音階外的音能量大得多', () => {
  const x = full.left;
  /** @param {number} f */
  const power = (f) => {
    const c = 2 * Math.cos((2 * Math.PI * f) / SAMPLE_RATE);
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < x.length; i++) {
      const s = x[i] + c * s1 - s2;
      s2 = s1;
      s1 = s;
    }
    return s1 * s1 + s2 * s2 - c * s1 * s2;
  };
  let inScale = 0;
  let outside = 0;
  for (let m = 52; m <= 88; m++) {
    const p = power(hz(m));
    if (PENTATONIC.has(m % 12)) inScale += p;
    else outside += p;
  }
  assert.ok(inScale / outside > 8, `音階內／外 = ${(inScale / outside).toFixed(1)}`);
});

test('循環接縫聽不出來（兩層各自、相加都是）：最後一個取樣接回第一個的落差不比曲中大，開頭沒有空白', () => {
  for (const ch of [full.left, full.right, theme.melody.left, theme.melody.right, theme.rhythm.left, theme.rhythm.right]) {
    const steps = [];
    for (let i = 1; i < ch.length; i += 7) steps.push(Math.abs(ch[i] - ch[i - 1]));
    steps.sort((a, b) => a - b);
    const p999 = steps[Math.floor(steps.length * 0.999)];
    assert.ok(Math.abs(ch[0] - ch[ch.length - 1]) <= p999, '接縫的落差在曲中常見範圍內');
    assert.ok(rmsOf(ch, 0, 0.2 * SAMPLE_RATE) > 0.3 * rmsOf(ch), '開頭有前一圈的殘響與尾音接著');
  }
});
