// @ts-check
/**
 * 原創音效：全部用 audio/dsp.js 現算（牌碰桌面、骰子、鈴聲、重擊、鞭炮、錢幣……），不載入錄音檔。
 * 什麼時候響哪一個由 audio/cues.js 決定；時間點量自參考影片第一局（docs/video-hand1.md 的「聲音」）。
 *
 * 每個音效是單聲道 Float32Array（取樣率 SAMPLE_RATE），峰值照 LEVELS 設定，彼此的相對音量在這裡就定好；
 * 同一個名稱每次算出來的取樣完全相同（雜訊有固定種子）。
 */
import { Rng } from '../core/rng.js';
import { SAMPLE_RATE, biquad, buffer, envelope, fmBell, hz, mixInto, mode, noise, normalize, osc, pluck } from './dsp.js';

/**
 * 牌、骰子打在桌面上的一聲：幾個高頻模態（材質的硬響）＋桌面低頻＋極短的雜音。
 * @param {string} seed
 * @param {{pitch?: number, hard?: number, body?: number, amp?: number}} [options]
 */
function clack(seed, { pitch = 1, hard = 1, body = 1, amp = 1 } = {}) {
  const rng = new Rng(seed);
  const j = () => 1 + (rng.next() - 0.5) * 0.06;
  const out = buffer(0.16);
  mixInto(out, mode(0.16, 1290 * pitch * j(), 0.018 * hard), 0, 0.32);
  mixInto(out, mode(0.16, 2380 * pitch * j(), 0.011 * hard), 0, 0.5);
  mixInto(out, mode(0.16, 3710 * pitch * j(), 0.007 * hard), 0, 0.36);
  mixInto(out, mode(0.16, 5530 * pitch * j(), 0.004 * hard), 0, 0.22);
  mixInto(out, mode(0.16, 185 * j(), 0.028), 0, 0.3 * body);
  const n = noise(0.008, `${seed}/n`);
  envelope(n, { attack: 0.0002, decay: 0.0012, release: 0.001 });
  biquad(n, { type: 'highpass', freq: 1800 });
  mixInto(out, n, 0, 0.9);
  for (let i = 0; i < out.length; i++) out[i] *= amp;
  return out;
}

/**
 * 一串碰撞聲：times 是各下的秒數，amps 是各下的大小。
 * @param {string} seed @param {number} seconds @param {number[]} times @param {(i: number) => number} amp
 * @param {{pitch?: number, spread?: number, hard?: number}} [options]
 */
function clatter(seed, seconds, times, amp, { pitch = 1, spread = 0.12, hard = 1 } = {}) {
  const rng = new Rng(seed);
  const out = buffer(seconds);
  times.forEach((t, i) => {
    const p = pitch * (1 + (rng.next() - 0.5) * spread);
    mixInto(out, clack(`${seed}/${i}`, { pitch: p, hard, body: 0.6 }), t, amp(i));
  });
  return out;
}

/** 刷的一聲：帶通雜音從 f0 掃到 f1 @param {string} seed @param {number} seconds @param {number} f0 @param {number} f1 */
function whooshOf(seed, seconds, f0, f1) {
  const n = noise(seconds, seed);
  biquad(n, { type: 'bandpass', freq: (t) => f0 * (f1 / f0) ** Math.min(1, t / seconds), q: 1.1 });
  const peakAt = seconds * 0.45;
  for (let i = 0; i < n.length; i++) {
    const t = i / SAMPLE_RATE;
    n[i] *= t < peakAt ? (t / peakAt) ** 1.5 : Math.exp(-(t - peakAt) / (seconds * 0.22));
  }
  return n;
}

/** 低沉的一擊（音高往下掉的正弦，像大鼓或衝擊） @param {number} seconds @param {number} f0 @param {number} f1 @param {number} decay */
function boom(seconds, f0, f1, decay) {
  const s = osc(seconds, (t) => f1 + (f0 - f1) * Math.exp(-t / 0.06));
  return envelope(s, { attack: 0.002, decay, release: 0.05 });
}

/** 鈸、碎音：高通雜訊加幾個金屬模態 @param {string} seed @param {number} seconds @param {number} decay */
function crash(seed, seconds, decay) {
  const n = noise(seconds, seed);
  biquad(n, { type: 'highpass', freq: 3800 });
  envelope(n, { attack: 0.001, decay, release: 0.05 });
  const out = buffer(seconds);
  mixInto(out, n, 0, 0.8);
  for (const [f, a] of [[3320, 0.12], [5140, 0.1], [6870, 0.08], [8130, 0.06]]) mixInto(out, mode(seconds, f, decay * 0.7), 0, a);
  return out;
}

/** @param {Float32Array} buf @param {number} level */
const level = (buf, level) => normalize([buf], level)[0];

/**
 * 你摸牌後的「叮」：一個乾淨的 668 Hz 純音（影片量到的主音，看不到泛音）。
 * 起音 0.07 秒、撐到 0.14 秒，再一路收到 0.62 秒
 * （用跟影片相同的量法配出來：+0.05 秒小 2.7 dB、+0.15 最大、+0.3 小 3.4、+0.45 小 9、+0.6 小 28 dB）。
 */
function ding() {
  const end = 0.62;
  const out = osc(end, 668);
  for (let i = 0; i < out.length; i++) {
    const t = i / SAMPLE_RATE;
    out[i] *= t < 0.07 ? t / 0.07 : t < 0.14 ? 1 : Math.max(0, (end - t) / (end - 0.14));
  }
  return out;
}

/**
 * 提示列出現（可以吃碰槓胡）：一聲清亮的「叮」，兩個分音同時響起：4436 Hz 為主、2358 Hz 小約 6 dB，再一絲 6.7 kHz。
 * 每個分音都是一下很快的敲擊（τ 0.03–0.04 秒）帶一條長尾巴，0.45 秒後尾巴收得更快
 * （照影片 43.83、95.45、96.95 秒三聲量到的頻率、強弱與衰減）。
 */
function alert() {
  const seconds = 1;
  const out = buffer(seconds);
  /** 一個分音：敲擊（振幅 strike、τ hit 秒）＋尾巴（振幅 tail、τ tau 秒） */
  const partial = (/** @type {number} */ f, /** @type {number} */ strike, /** @type {number} */ hit, /** @type {number} */ tail, /** @type {number} */ tau) => {
    mixInto(out, mode(seconds, f, hit, strike), 0, 1);
    mixInto(out, mode(seconds, f, tau, tail), 0, 1);
  };
  // 參數用跟影片相同的量法（22050 Hz、2048 點窗）配出來：4436 Hz 的曲線 0／−13.9／−16／−17.4／−25 dB（影片 0／−14.1／−16.1／−16.5／−25.7）
  partial(4436, 1, 0.03, 0.06, 1.2);
  partial(2358, 0.238, 0.04, 0.071, 0.5);
  mixInto(out, mode(0.2, 6700, 0.03, 0.05), 0, 1);
  const knee = Math.round(0.45 * SAMPLE_RATE);
  for (let i = knee; i < out.length; i++) out[i] *= Math.exp(-(i - knee) / (0.193 * SAMPLE_RATE));
  return envelope(out, { attack: 0.002, release: 0.03 });
}

/** 吃、碰的金字：低音一擊＋金屬響＋刷聲 */
function callout() {
  const out = buffer(0.8);
  mixInto(out, boom(0.5, 190, 68, 0.12), 0, 0.9);
  mixInto(out, fmBell(hz(79), 0.7, { ratio: 1.41, index: 2.6, indexDecay: 0.09, decay: 0.26 }), 0.005, 0.45);
  const s = noise(0.14, 'callout/swish');
  biquad(s, { type: 'highpass', freq: 3000 });
  envelope(s, { attack: 0.004, decay: 0.035, release: 0.02 });
  mixInto(out, s, 0, 0.5);
  return out;
}

/** 槓：兩下重擊＋較低的鑼 */
function kong() {
  const out = buffer(1.1);
  mixInto(out, boom(0.5, 170, 60, 0.12), 0, 0.85);
  mixInto(out, boom(0.6, 150, 52, 0.16), 0.12, 1);
  mixInto(out, fmBell(hz(67), 1.0, { ratio: 1.48, index: 3, indexDecay: 0.12, decay: 0.38 }), 0.12, 0.45);
  const s = noise(0.16, 'kong/swish');
  biquad(s, { type: 'highpass', freq: 2600 });
  envelope(s, { attack: 0.003, decay: 0.04, release: 0.02 });
  mixInto(out, s, 0.115, 0.45);
  return out;
}

/** 聽：五聲音階往上閃一串鈴 */
function ready() {
  const out = buffer(0.9);
  [86, 88, 90, 93, 95, 98].forEach((m, i) => {
    mixInto(out, fmBell(hz(m), 0.6, { ratio: 3.01, index: 0.6, indexDecay: 0.05, decay: 0.16 }), i * 0.035, 0.55 - i * 0.04);
  });
  mixInto(out, crash('ready/air', 0.7, 0.18), 0.02, 0.12);
  return out;
}

/** 「自摸」大字定格的那一擊在音效開始後幾秒（影片 98.05 刷聲、98.48 重擊） */
export const TSUMO_HIT = 0.45;

/** 自摸的大字：先一道亮光刷過（大字出現），TSUMO_HIT 秒後重低音＋鑼＋碎音（「自摸！」定格） */
function tsumo() {
  const out = buffer(2.7);
  mixInto(out, whooshOf('tsumo/shine', 0.35, 1800, 7000), 0, 0.5);
  mixInto(out, fmBell(hz(86), 0.5, { ratio: 2.01, index: 1.2, indexDecay: 0.1, decay: 0.15 }), 0.02, 0.15);
  const hit = TSUMO_HIT;
  mixInto(out, boom(1.2, 120, 38, 0.42), hit, 1);
  mixInto(out, fmBell(hz(43), 2.2, { ratio: 1.483, index: 4, indexDecay: 0.3, decay: 0.9 }), hit + 0.01, 0.5);
  mixInto(out, fmBell(hz(55), 2.0, { ratio: 2.76, index: 1.5, indexDecay: 0.2, decay: 0.55 }), hit + 0.01, 0.2);
  mixInto(out, crash('tsumo/crash', 1.6, 0.42), hit + 0.005, 0.55);
  return out;
}

/**
 * 掌聲：很多下短促的拍手（帶通雜音）隨機疊成一片，起音 0.25 秒、最後 0.8 秒淡出。
 * @param {string} seed @param {number} seconds @param {number} rate 平均每秒幾下
 */
function applause(seed, seconds, rate) {
  const out = buffer(seconds);
  const rng = new Rng(seed);
  let t = 0;
  for (let i = 0; t < seconds - 0.03; i++) {
    const clap = noise(0.03, `${seed}/${i}`);
    biquad(clap, { type: 'bandpass', freq: 900 + rng.next() * 2600, q: 1.2 });
    envelope(clap, { attack: 0.0008, decay: 0.006 + rng.next() * 0.006, release: 0.005 });
    mixInto(out, clap, t, 0.4 + rng.next() * 0.6);
    t += -Math.log(1 - rng.next()) / rate;
  }
  return envelope(out, { attack: 0.25, hold: seconds, release: 0.8 });
}

/**
 * 過場的慶祝（約 4.2 秒）：前 2 秒鞭炮、整段掌聲鋪底、古箏往上刮奏與最後的和弦輪指。
 * 影片 100.45–104.6 秒是一整片連續的歡呼噪音，這裡用鞭炮＋掌聲做出同樣長度與密度的一片聲音。
 */
function fanfare() {
  const seconds = 4.2;
  const out = buffer(seconds);
  const rng = new Rng('fanfare/crackers');
  let t = 0.02;
  for (let i = 0; t < 2.0; i++) {
    const n = noise(0.012, `fanfare/c${i}`);
    biquad(n, { type: 'bandpass', freq: 2200 + rng.next() * 3800, q: 0.9 });
    envelope(n, { attack: 0.0003, decay: 0.0025 + rng.next() * 0.002, release: 0.002 });
    mixInto(out, n, t, (0.5 + rng.next() * 0.5) * (1 - t / 2.6));
    t += rng.next() < 0.3 ? 0.008 + rng.next() * 0.012 : 0.025 + rng.next() * 0.045;
  }
  mixInto(out, applause('fanfare/applause', seconds, 70), 0, 0.5);
  const run = [74, 76, 78, 81, 83, 86, 88, 90, 93];
  run.forEach((m, i) => mixInto(out, pluck(hz(m), 0.9, { sustain: 0.9, bright: 0.75, position: 0.12, seed: `fanfare/run${i}` }), 0.04 + i * 0.055, 0.5));
  const chord = [74, 81, 86, 90];
  for (let k = 0; k < 14; k++) {
    chord.forEach((m, i) => {
      if ((k + i) % 2 === 0) mixInto(out, pluck(hz(m), 0.5, { sustain: 0.5, bright: 0.65, position: 0.1, seed: `fanfare/t${k}/${i}` }), 0.62 + k * 0.055, 0.22 * (1 - k / 18));
    });
  }
  chord.forEach((m, i) => mixInto(out, pluck(hz(m), 1.6, { sustain: 1.6, bright: 0.6, position: 0.14, seed: `fanfare/end${i}` }), 1.42, 0.35));
  return out;
}

/** 結算面板的錢幣聲 */
function coins() {
  const out = buffer(1.1);
  const rng = new Rng('coins');
  let t = 0;
  for (let i = 0; i < 10; i++) {
    const f = 3200 + rng.next() * 2400;
    mixInto(out, fmBell(f, 0.35, { ratio: 2.76, index: 1.4, indexDecay: 0.02, decay: 0.07 + rng.next() * 0.1 }), t, 0.35 + rng.next() * 0.4);
    t += 0.04 + rng.next() * 0.08 * (1 + i / 6);
  }
  return out;
}

/** 貼圖跳出來的「啵」 */
function sticker() {
  const out = buffer(0.2);
  const s = osc(0.2, (t) => 380 + 600 * Math.exp(-t / 0.02));
  envelope(s, { attack: 0.002, decay: 0.045, release: 0.02 });
  mixInto(out, s, 0, 1);
  mixInto(out, mode(0.2, 2600, 0.004), 0, 0.25);
  return out;
}

/** 按鈕的「答」 */
function tap() {
  const out = buffer(0.06);
  mixInto(out, mode(0.06, 1900, 0.006), 0, 1);
  mixInto(out, mode(0.06, 3100, 0.003), 0, 0.4);
  return out;
}

/** 骰子落進骰盤：三顆先後撞到盤底、彈幾下、最後滾動停住（約 0.95 秒） */
function dice() {
  const rng = new Rng('dice');
  const times = [];
  const amps = [];
  for (let d = 0; d < 3; d++) {
    let t = d * 0.022 + rng.next() * 0.01;
    let gap = 0.15 + rng.next() * 0.03;
    let a = 1 - d * 0.12;
    while (t < 0.62) {
      times.push(t);
      amps.push(a);
      t += gap;
      gap *= 0.68;
      a *= 0.72;
      if (gap < 0.018) break;
    }
  }
  for (let t = 0.3; t < 0.85; t += 0.018 + rng.next() * 0.03) {
    times.push(t);
    amps.push(0.16 * (1 - (t - 0.3) / 0.6));
  }
  const out = clatter('dice/hits', 1.0, times, (i) => amps[i], { pitch: 1.35, spread: 0.2, hard: 0.7 });
  mixInto(out, mode(1.0, 236, 0.05), 0, 0.25);
  return out;
}

/** 四邊牌牆長出來（0.9 秒，一路輕輕的喀喀聲） */
function wall() {
  const rng = new Rng('wall');
  const times = [];
  for (let t = 0; t < 0.88; t += 0.034 + rng.next() * 0.02) times.push(t);
  return clatter('wall/hits', 1.05, times, (i) => 0.45 + 0.3 * Math.sin(i * 1.7) ** 2, { pitch: 0.92, spread: 0.18, hard: 0.8 });
}

/** 一輪配牌（每家 4 張一起落下） */
function deal() {
  const times = [0, 0.018, 0.05, 0.068, 0.1, 0.118, 0.15, 0.168];
  return clatter('deal/hits', 0.36, times, (i) => (i % 2 === 0 ? 1 : 0.6), { pitch: 0.95, spread: 0.15 });
}

/** 補花理牌：一陣洗牌似的碰撞加滑動 */
function sort() {
  const rng = new Rng('sort');
  const times = [];
  for (let t = 0; t < 0.32; t += 0.02 + rng.next() * 0.025) times.push(t);
  const out = clatter('sort/hits', 0.5, times, (i) => 0.4 + 0.6 * rng.next(), { pitch: 1.05, spread: 0.2, hard: 0.8 });
  mixInto(out, whooshOf('sort/slide', 0.3, 1400, 2600), 0, 0.25);
  return out;
}

/** 摸牌：輕輕滑一下再一聲小小的喀 */
function draw() {
  const out = buffer(0.16);
  mixInto(out, whooshOf('draw/slide', 0.06, 1800, 3200), 0, 0.35);
  mixInto(out, clack('draw', { pitch: 1.12, hard: 0.7, body: 0.4 }), 0.04, 0.8);
  return out;
}

/** 流局：一聲低低的鑼 */
function drawGame() {
  const out = buffer(1.6);
  mixInto(out, fmBell(hz(45), 1.6, { ratio: 1.483, index: 2.5, indexDecay: 0.25, decay: 0.6 }), 0, 1);
  return out;
}

/** 每個音效的做法與峰值（相對音量） */
const RECIPES = Object.freeze({
  discard: [() => clack('discard', { pitch: 1, hard: 1.1 }), 0.8],
  draw: [draw, 0.38],
  place: [() => clack('place', { pitch: 0.84, hard: 1.2, body: 1.4 }), 0.5],
  dice: [dice, 0.62],
  whoosh: [() => whooshOf('whoosh', 0.3, 700, 2600), 0.32],
  swish: [() => whooshOf('swish', 0.16, 1500, 4200), 0.26],
  wall: [wall, 0.3],
  deal: [deal, 0.42],
  sort: [sort, 0.45],
  ding: [ding, 0.42],
  alert: [alert, 0.5],
  callout: [callout, 0.82],
  kong: [kong, 0.88],
  ready: [ready, 0.6],
  tsumo: [tsumo, 0.95],
  fanfare: [fanfare, 0.78],
  coins: [coins, 0.5],
  sticker: [sticker, 0.4],
  tap: [tap, 0.32],
  drawGame: [drawGame, 0.7],
});

/** @typedef {keyof typeof RECIPES} SoundName */

/** 所有音效名稱 @type {SoundName[]} */
export const SOUND_NAMES = /** @type {SoundName[]} */ (Object.keys(RECIPES));

/** 算出一個音效（單聲道，取樣率 SAMPLE_RATE） @param {SoundName} name */
export function renderSound(name) {
  const recipe = RECIPES[name];
  if (!recipe) throw new Error(`沒有這個音效：${name}`);
  const [make, peak] = recipe;
  return level(make(), peak);
}
