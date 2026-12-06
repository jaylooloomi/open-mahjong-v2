// @ts-check
/**
 * 原創配樂：牌桌上的背景音樂。D 宮五聲音階（只用 D E F# A B），126 BPM，16 小節一循環（約 30.5 秒）。
 *
 * 拍速取參考影片牌局中背景音樂的節拍（約 126 BPM）；旋律、和聲、配器全部自己寫，與影片的曲子無關：
 *   古箏（Karplus–Strong 撥弦）彈主旋律；較亮、較短的撥奏彈分解和弦；撥弦低音與柔和的長音墊底；
 *   手鼓、木魚、沙鈴打節奏，每四小節開頭一聲小鈸；最後一小節古箏往上刮奏，接回開頭。
 * 分成兩層同步循環：旋律層（古箏旋律、刮奏、分解和弦、長音）與節奏層（低音、手鼓、木魚、沙鈴、小鈸）。
 * 段落照影片（FORM）：每局配完牌後配樂從頭開始，前 114 拍兩層都放（完整編制），之後只剩旋律層（輕柔段）。
 * renderTheme() 算出可以無縫循環的立體聲：最後幾個音與殘響的尾巴繞回循環開頭。
 */
import { Rng } from '../core/rng.js';
import { SAMPLE_RATE, biquad, buffer, envelope, hz, limit, lowpass1, mixInto, mode, noise, osc, peakOf, pluck, reverb } from './dsp.js';

export const THEME = Object.freeze({
  bpm: 126,
  /** 主旋律（古箏）：每小節 8 個八分音符；「音名:八分音符數」（省略 = 1），r 是休止 */
  lead: Object.freeze([
    'F#5:2 E5 D5 E5:2 A4:2',
    'B4:2 D5 E5 F#5:3 E5',
    'D5:2 B4 A4 B4:2 D5 B4',
    'A4:6 r:2',
    'F#5:2 E5 D5 E5:2 A5:2',
    'F#5:2 E5 D5 B4:3 D5',
    'E5:2 D5 B4 A4 B4 D5 E5',
    'D5:6 r:2',
    'A5 B5 A5 F#5 E5:2 F#5:2',
    'A5:3 F#5 E5:2 D5:2',
    'B4 D5 E5 F#5 E5 D5 B4:2',
    'A4:4 B4:2 D5:2',
    'F#5:2 E5 D5 E5:2 A4:2',
    'B4:2 D5 E5 F#5:2 A5:2',
    'B5:2 A5 F#5 E5 D5 E5:2',
    'D5:4 r:4',
  ]),
  /** 每小節的和弦 */
  chords: Object.freeze(['D', 'Bm', 'Em', 'A', 'D', 'Bm', 'Em', 'D', 'Bm', 'F#m', 'Em', 'A', 'D', 'Bm', 'Em', 'D']),
  /** 最後一小節後半的古箏刮奏（由低往高） */
  glissando: Object.freeze(['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6']),
});

/**
 * 和弦的配置（全部只用五聲音階的音）：bass = 第 1、3 拍的低音，arp = 分解和弦的四個音，pad = 長音。
 * @type {Readonly<Record<string, {bass: number[], arp: number[], pad: number[]}>>}
 */
export const CHORDS = Object.freeze({
  D: { bass: [38, 45], arp: [57, 62, 66, 69], pad: [50, 57] },
  Bm: { bass: [47, 42], arp: [54, 59, 62, 66], pad: [47, 54] },
  Em: { bass: [40, 47], arp: [52, 59, 62, 64], pad: [52, 59] },
  A: { bass: [45, 40], arp: [52, 57, 59, 64], pad: [45, 52] },
  'F#m': { bass: [42, 45], arp: [54, 57, 64, 66], pad: [54, 57] },
});

/** 分解和弦每個八分音符彈 arp 的第幾個音 */
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 3];

const NOTE_RE = /^([A-G])(#|b)?(-?\d)$/;
const STEP = /** @type {Record<string, number>} */ ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });

/** 音名 → MIDI 音高（C4 = 60） @param {string} name */
export function midiOf(name) {
  const m = NOTE_RE.exec(name);
  if (!m) throw new Error(`看不懂的音名：${name}`);
  return 12 * (Number(m[3]) + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/**
 * 解析一小節：回傳每個音的 MIDI（休止為 null）、起點與長度（以八分音符計）。
 * @param {string} text @returns {Array<{midi: number|null, start: number, length: number}>}
 */
export function parseBar(text) {
  let at = 0;
  return text.trim().split(/\s+/).map((token) => {
    const [name, len] = token.split(':');
    const length = len ? Number(len) : 1;
    const note = { midi: name === 'r' ? null : midiOf(name), start: at, length };
    at += length;
    return note;
  });
}

/** 一個八分音符幾秒 @param {{bpm: number}} theme */
export const eighthOf = (theme) => 30 / theme.bpm;

/** 一循環幾秒 @param {{bpm: number, lead: readonly string[]}} theme */
export const loopSecondsOf = (theme) => eighthOf(theme) * 8 * theme.lead.length;

/**
 * 每局配樂的段落（照影片第一、二局量到的）：配完牌後配樂從頭開始，前 114 拍（28.5 小節）低音與打擊樂都在，
 * 之後退掉、只剩旋律層直到這局結束。影片第一局 20.17 秒起完整編制、74.45 秒退成輕柔段，在 126 BPM 剛好 114 拍；
 * 第二局 118.3 秒起、約 172.6 秒退（同樣長）。
 */
export const FORM = Object.freeze({ fullBeats: 114 });

/** 完整編制幾秒（126 BPM 約 54.29 秒） @param {{bpm: number}} [theme] */
export const fullSecondsOf = (theme = THEME) => (FORM.fullBeats * 60) / theme.bpm;

/** @typedef {{left: Float32Array, right: Float32Array}} Stem */

/** 每層最尖的峰壓掉幾 dB */
const LIMIT_DB = 9;

/** @typedef {{melody: Stem, rhythm: Stem, seconds: number, sampleRate: number}} ThemeAudio */

/**
 * 算出整首：旋律層與節奏層，各自是可無縫循環的立體聲，用同一個倍數正規化（兩層相加的峰值 0.85）。
 * @param {typeof THEME} [theme]
 * @returns {ThemeAudio}
 */
export function renderTheme(theme = THEME) {
  const steps = renderThemeSteps(theme);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * 跟 renderTheme 一樣，但一步一步算（每步最多約 0.2 秒：每四小節、每次殘響、每次限制器），
 * 瀏覽器可以在步與步之間先畫畫面，第一次點擊後才不會卡住一秒多。
 * @param {typeof THEME} [theme]
 * @returns {Generator<undefined, ThemeAudio, undefined>}
 */
export function* renderThemeSteps(theme = THEME) {
  const sr = SAMPLE_RATE;
  const e8 = eighthOf(theme);
  const barSec = e8 * 8;
  const loopN = Math.round(loopSecondsOf(theme) * sr);
  const total = loopN / sr + 3;
  const layers = { melody: [buffer(total), buffer(total)], rhythm: [buffer(total), buffer(total)] };
  /** @param {'melody'|'rhythm'} layer @param {Float32Array} mono @param {number} at @param {number} gain @param {number} pan */
  const put = (layer, mono, at, gain, pan) => {
    const [L, R] = layers[layer];
    const a = ((pan + 1) * Math.PI) / 4;
    mixInto(L, mono, at, gain * Math.cos(a));
    mixInto(R, mono, at, gain * Math.sin(a));
  };
  const rng = new Rng('theme');
  const human = () => (rng.next() - 0.5) * 0.012;

  for (let b = 0; b < theme.lead.length; b++) {
    for (const note of parseBar(theme.lead[b])) {
      if (note.midi == null) continue;
      const at = b * barSec + note.start * e8 + human();
      const len = note.length * e8;
      const tone = pluck(hz(note.midi), len + 1.1, { sustain: 1.5, bright: 0.4, position: 0.13, seed: `lead/${b}/${note.start}` });
      biquad(tone, { type: 'lowpass', freq: 1700, q: 0.6 });
      put('melody', tone, at, 0.55 * (note.start % 2 === 0 ? 1 : 0.86), 0.12);
    }
    if (b % 4 === 3) yield;
  }

  theme.glissando.forEach((name, i) => {
    const at = (theme.lead.length - 1) * barSec + 4 * e8 + 0.05 + i * 0.072;
    const tone = pluck(hz(midiOf(name)), 1.6, { sustain: 1.4, bright: 0.6, position: 0.12, seed: `gliss/${i}` });
    put('melody', tone, at, 0.3 + i * 0.012, -0.3 + (0.6 * i) / (theme.glissando.length - 1));
  });

  for (let b = 0; b < theme.chords.length; b++) {
    const chord = CHORDS[theme.chords[b]];
    const t0 = b * barSec;
    ARP_PATTERN.forEach((k, i) => {
      const tone = pluck(hz(chord.arp[k]), 0.55, { sustain: 0.45, bright: 0.45, position: 0.08, seed: `arp/${b}/${i}` });
      biquad(tone, { type: 'lowpass', freq: 1300, q: 0.6 });
      put('melody', tone, t0 + i * e8 + human(), i % 2 === 0 ? 0.24 : 0.17, -0.38);
    });
    chord.bass.forEach((m, i) => {
      const at = t0 + i * 4 * e8;
      const string = pluck(hz(m), 1.0, { sustain: 1.0, bright: 0.2, position: 0.32, seed: `bass/${b}/${i}` });
      put('rhythm', string, at, 0.5, 0);
      const sub = osc(0.9, hz(m), { type: 'triangle' });
      envelope(sub, { attack: 0.006, decay: 0.35, release: 0.08 });
      put('melody', sub, at, 0.22, 0);
    });
    chord.pad.forEach((m, i) => {
      const pad = osc(barSec + 0.4, hz(m) * (i === 0 ? 0.999 : 1.001), { type: 'triangle' });
      lowpass1(pad, 700);
      envelope(pad, { attack: 0.35, hold: barSec - 0.3, decay: 0.5, release: 0.4 });
      put('rhythm', pad, t0, 0.07, i === 0 ? -0.3 : 0.3);
    });
    if (b % 4 === 3) yield;
  }

  for (let b = 0; b < theme.lead.length; b++) {
    const t0 = b * barSec;
    const s16 = e8 / 2;
    const section = Math.floor(b / 4);
    const drums = [0, 8];
    if (b % 4 === 2) drums.push(14);
    if (section === 2) drums.push(10);
    for (const p of drums) put('rhythm', drum(`drum/${b}/${p}`), t0 + p * s16, p === 0 ? 0.42 : 0.34, 0);
    for (const p of [4, 12]) put('rhythm', block(2050, `blk/${b}/${p}`), t0 + p * s16 + human(), 0.12, 0.42);
    if (section === 2) for (const p of [6, 14]) put('rhythm', block(1480, `blk2/${b}/${p}`), t0 + p * s16 + human(), 0.08, 0.42);
    for (let p = 0; p < 16; p += 2) {
      // 沙鈴一半在旋律層：輕柔段還留著一點沙沙聲（影片的輕柔段高頻只比完整編制小約 9 dB）
      const shk = shaker(`shk/${b}/${p}`);
      const at = t0 + p * s16 + human();
      const level = p % 4 === 2 ? 0.07 : 0.04;
      put('melody', shk, at, level * 0.4, -0.25);
      put('rhythm', shk, at, level * 0.6, -0.25);
    }
    if (b % 4 === 0) put('rhythm', cymbal(`cym/${b}`), t0, 0.1, 0.3);
    if (b % 4 === 3) yield;
  }

  /** 加殘響，再把循環點之後的部分（最後幾個音與殘響）繞回開頭，重複播放時接縫聽不出來 @param {Float32Array[]} pair @returns {Stem} */
  const wrap = ([L, R]) => {
    const [wl, wr] = reverb(L, R, { room: 0.72, damp: 0.45, wet: 0.22, tail: 1.5 });
    const left = new Float32Array(loopN);
    const right = new Float32Array(loopN);
    for (let i = 0; i < wl.length; i++) {
      left[i % loopN] += wl[i];
      right[i % loopN] += wr[i];
    }
    return { left, right };
  };
  const melody = wrap(layers.melody);
  yield;
  const rhythm = wrap(layers.rhythm);
  yield;
  // 撥弦與鼓的起音很尖：兩層各自用前瞻限制器把最尖的峰壓掉 LIMIT_DB，峰均比才接近影片的配樂（約 10–11.5 dB），
  // 整體開得夠大聲也不會讓總輸出的壓縮器跟著鼓點一直壓
  for (const stem of [melody, rhythm]) {
    const peak = Math.max(peakOf(stem.left), peakOf(stem.right));
    limit([stem.left, stem.right], { ceiling: peak * 10 ** (-LIMIT_DB / 20), loop: true });
    yield;
  }
  const full = fullMix({ melody, rhythm });
  const k = 0.85 / Math.max(peakOf(full.left), peakOf(full.right));
  for (const ch of [melody.left, melody.right, rhythm.left, rhythm.right]) for (let i = 0; i < loopN; i++) ch[i] *= k;
  return { melody, rhythm, seconds: loopN / sr, sampleRate: sr };
}

/** 完整編制（兩層相加） @param {{melody: Stem, rhythm: Stem}} layers @returns {Stem} */
export function fullMix({ melody, rhythm }) {
  const left = new Float32Array(melody.left.length);
  const right = new Float32Array(melody.right.length);
  for (let i = 0; i < left.length; i++) {
    left[i] = melody.left[i] + rhythm.left[i];
    right[i] = melody.right[i] + rhythm.right[i];
  }
  return { left, right };
}

/** 手鼓：音高往下掉的低音＋一點皮面雜音 @param {string} seed */
function drum(seed) {
  const out = osc(0.35, (t) => 78 + 70 * Math.exp(-t / 0.03));
  envelope(out, { attack: 0.002, decay: 0.11, release: 0.05 });
  const skin = noise(0.05, seed);
  biquad(skin, { type: 'bandpass', freq: 900, q: 0.8 });
  envelope(skin, { attack: 0.001, decay: 0.012, release: 0.01 });
  mixInto(out, skin, 0, 0.35);
  return out;
}

/** 木魚：兩個短促的木頭模態 @param {number} f @param {string} seed */
function block(f, seed) {
  const out = buffer(0.12);
  mixInto(out, mode(0.12, f, 0.022), 0, 1);
  mixInto(out, mode(0.12, f * 1.58, 0.012), 0, 0.4);
  const n = noise(0.004, seed);
  mixInto(out, n, 0, 0.2);
  return out;
}

/** 沙鈴 @param {string} seed */
function shaker(seed) {
  const n = noise(0.08, seed);
  biquad(n, { type: 'highpass', freq: 5500 });
  return envelope(n, { attack: 0.006, decay: 0.022, release: 0.02 });
}

/** 小鈸 @param {string} seed */
function cymbal(seed) {
  const n = noise(1.4, seed);
  biquad(n, { type: 'bandpass', freq: 6800, q: 0.6 });
  envelope(n, { attack: 0.002, decay: 0.45, release: 0.1 });
  const out = buffer(1.4);
  mixInto(out, n, 0, 1);
  for (const [f, a] of [[3310, 0.15], [4980, 0.12], [6420, 0.1]]) mixInto(out, mode(1.4, f, 0.35), 0, a);
  return out;
}
