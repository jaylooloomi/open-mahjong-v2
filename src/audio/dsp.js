// @ts-check
/**
 * 聲音合成的小工具（純 JS，不碰 WebAudio）：振盪器、包絡、濾波、撥弦、鈴聲、殘響、聲像、WAV 編碼。
 *
 * 每個函式都產生或改寫 Float32Array，所以 Node 測試與瀏覽器算出一模一樣的取樣；
 * 瀏覽器只把算好的取樣交給 AudioBuffer 播放（見 audio/engine.js）。音效與配樂全部由這裡的函式現算，
 * 不載入任何錄音檔。
 */
import { Rng } from '../core/rng.js';

/** 合成用的取樣率（播放時由瀏覽器轉成聲卡的取樣率） */
export const SAMPLE_RATE = 32000;
const TAU = Math.PI * 2;

/** 長度 seconds 秒的空白單聲道 @param {number} seconds @param {number} [sr] */
export function buffer(seconds, sr = SAMPLE_RATE) {
  return new Float32Array(Math.max(1, Math.round(seconds * sr)));
}

/**
 * 把 src 疊進 dst（從第 at 秒起，乘上 gain）；超出 dst 的部分丟掉。
 * @param {Float32Array} dst @param {Float32Array} src @param {number} [at] @param {number} [gain] @param {number} [sr]
 */
export function mixInto(dst, src, at = 0, gain = 1, sr = SAMPLE_RATE) {
  const off = Math.round(at * sr);
  const start = Math.max(0, -off);
  const end = Math.min(src.length, dst.length - off);
  for (let i = start; i < end; i++) dst[i + off] += src[i] * gain;
  return dst;
}

/** 可重現的白噪音（-1..1） @param {number} seconds @param {string} seed @param {number} [sr] */
export function noise(seconds, seed, sr = SAMPLE_RATE) {
  const rng = new Rng(seed);
  const out = buffer(seconds, sr);
  for (let i = 0; i < out.length; i++) out[i] = rng.next() * 2 - 1;
  return out;
}

/**
 * 原地乘上包絡：attack 秒線性上升 → hold 秒 → 以時間常數 decay 指數衰減到 sustain → 最後 release 秒淡到 0。
 * decay = Infinity 表示不衰減。
 * @param {Float32Array} buf
 * @param {{attack?: number, hold?: number, decay?: number, sustain?: number, release?: number}} [shape]
 * @param {number} [sr]
 */
export function envelope(buf, { attack = 0.002, hold = 0, decay = Infinity, sustain = 0, release = 0.01 } = {}, sr = SAMPLE_RATE) {
  const a = Math.max(1, Math.round(attack * sr));
  const h = Math.round(hold * sr);
  const r = Math.min(buf.length, Math.max(1, Math.round(release * sr)));
  const k = Number.isFinite(decay) ? Math.exp(-1 / (decay * sr)) : 1;
  let level = 1;
  for (let i = 0; i < buf.length; i++) {
    let g;
    if (i < a) g = i / a;
    else if (i < a + h) g = 1;
    else {
      level = sustain + (level - sustain) * k;
      g = level;
    }
    const left = buf.length - i;
    if (left < r) g *= left / r;
    buf[i] *= g;
  }
  return buf;
}

/**
 * 振盪器。freq 可以是常數或 (秒) => Hz（滑音）；square、saw 用 polyBLEP 去掉鋸齒雜音。
 * @param {number} seconds
 * @param {number|((t: number) => number)} freq
 * @param {{type?: 'sine'|'triangle'|'square'|'saw', phase?: number}} [options]
 * @param {number} [sr]
 */
export function osc(seconds, freq, { type = 'sine', phase = 0 } = {}, sr = SAMPLE_RATE) {
  const out = buffer(seconds, sr);
  const f = typeof freq === 'function' ? freq : () => freq;
  let p = phase - Math.floor(phase);
  for (let i = 0; i < out.length; i++) {
    const dt = Math.min(0.49, f(i / sr) / sr);
    let v;
    if (type === 'sine') v = Math.sin(TAU * p);
    else if (type === 'triangle') v = 1 - 4 * Math.abs(p - 0.5);
    else if (type === 'saw') v = 2 * p - 1 - polyBlep(p, dt);
    else v = (p < 0.5 ? 1 : -1) + polyBlep(p, dt) - polyBlep((p + 0.5) % 1, dt);
    out[i] = v;
    p += dt;
    if (p >= 1) p -= 1;
  }
  return out;
}

/** @param {number} p 相位 0..1 @param {number} dt 每取樣相位增量 */
function polyBlep(p, dt) {
  if (p < dt) {
    const x = p / dt;
    return x + x - x * x - 1;
  }
  if (p > 1 - dt) {
    const x = (p - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/**
 * 衰減的正弦（打擊樂器的一個振動模態）：amp·e^(−t/tau)·sin(2πft)。
 * @param {number} seconds @param {number} freq @param {number} tau @param {number} [amp] @param {number} [sr]
 */
export function mode(seconds, freq, tau, amp = 1, sr = SAMPLE_RATE) {
  const out = buffer(seconds, sr);
  const w = (TAU * freq) / sr;
  const k = Math.exp(-1 / (tau * sr));
  let g = amp;
  // 遞迴正弦：s[n] = 2cos(w)s[n−1] − s[n−2]，比每點算 sin 快
  const c = 2 * Math.cos(w);
  let s1 = Math.sin(-w);
  let s2 = Math.sin(-2 * w);
  for (let i = 0; i < out.length; i++) {
    const s = c * s1 - s2;
    s2 = s1;
    s1 = s;
    out[i] = s * g;
    g *= k;
  }
  return out;
}

/**
 * RBJ 雙二階濾波（原地）。freq 可以是 (秒) => Hz（掃頻，每 32 個取樣重算係數）。
 * @param {Float32Array} buf
 * @param {{type: 'lowpass'|'highpass'|'bandpass'|'peaking', freq: number|((t: number) => number), q?: number, gain?: number}} options
 * @param {number} [sr]
 */
export function biquad(buf, { type, freq, q = Math.SQRT1_2, gain = 0 }, sr = SAMPLE_RATE) {
  const f = typeof freq === 'function' ? freq : () => freq;
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  const update = (/** @type {number} */ t) => {
    const fc = Math.min(sr * 0.45, Math.max(10, f(t)));
    const w0 = (TAU * fc) / sr;
    const cw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const A = 10 ** (gain / 40);
    let a0;
    if (type === 'lowpass') [b0, b1, b2, a0] = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2, 1 + alpha];
    else if (type === 'highpass') [b0, b1, b2, a0] = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + alpha];
    else if (type === 'bandpass') [b0, b1, b2, a0] = [alpha, 0, -alpha, 1 + alpha];
    else [b0, b1, b2, a0] = [1 + alpha * A, -2 * cw, 1 - alpha * A, 1 + alpha / A];
    const a2raw = type === 'peaking' ? 1 - alpha / A : 1 - alpha;
    b0 /= a0; b1 /= a0; b2 /= a0;
    a1 = (-2 * cw) / a0;
    a2 = a2raw / a0;
  };
  const sweeping = typeof freq === 'function';
  update(0);
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < buf.length; i++) {
    if (sweeping && (i & 31) === 0) update(i / sr);
    const x = buf[i];
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    buf[i] = y;
  }
  return buf;
}

/** 一階低通（原地） @param {Float32Array} buf @param {number} cutoff @param {number} [sr] */
export function lowpass1(buf, cutoff, sr = SAMPLE_RATE) {
  const a = 1 - Math.exp((-TAU * cutoff) / sr);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += a * (buf[i] - y);
    buf[i] = y;
  }
  return buf;
}

/**
 * Karplus–Strong 撥弦（加分數延遲全通濾波，音準準確到 1 音分以內）。
 * sustain：大約多少秒衰減 60 dB；bright 0..1：撥弦雜音的亮度；position 0..0.5：撥弦位置（越小越亮、越像指甲）。
 * @param {number} freq @param {number} seconds
 * @param {{sustain?: number, bright?: number, position?: number, seed?: string, amp?: number}} [options]
 * @param {number} [sr]
 */
export function pluck(freq, seconds, { sustain = 1.5, bright = 0.6, position = 0.18, seed = 'pluck', amp = 1 } = {}, sr = SAMPLE_RATE) {
  const out = buffer(seconds, sr);
  const period = sr / freq;
  // 迴圈延遲 = N（延遲線）+ 0.5（兩點平均）+ d（全通的分數延遲，取 0.1..1.1 之間）
  const N = Math.max(2, Math.floor(period - 0.6));
  const d = period - 0.5 - N;
  const C = (1 - d) / (1 + d);
  const g = 10 ** (-3 / (freq * Math.max(0.05, sustain)));
  // 激發：一個週期的低通雜訊，減去撥弦位置延遲的自己（梳狀），模仿指甲撥在弦的某一點
  const exc = noise(N / sr + 2 / sr, `${seed}/${freq.toFixed(2)}`, sr).subarray(0, N);
  lowpass1(exc, 500 + bright * 9000, sr);
  const pick = Math.max(1, Math.round(position * N));
  const shaped = new Float32Array(N);
  let mean = 0;
  for (let i = 0; i < N; i++) {
    shaped[i] = exc[i] - (i >= pick ? exc[i - pick] : 0);
    mean += shaped[i];
  }
  mean /= N;
  let peakAbs = 1e-9;
  for (let i = 0; i < N; i++) {
    shaped[i] -= mean;
    peakAbs = Math.max(peakAbs, Math.abs(shaped[i]));
  }
  let avgPrev = 0;
  let apPrev = 0;
  for (let n = 0; n < out.length; n++) {
    const y1 = n - N >= 0 ? out[n - N] : 0;
    const y2 = n - N - 1 >= 0 ? out[n - N - 1] : 0;
    const avg = 0.5 * (y1 + y2);
    const ap = C * avg + avgPrev - C * apPrev;
    avgPrev = avg;
    apPrev = ap;
    out[n] = (n < N ? shaped[n] / peakAbs : 0) + g * ap;
  }
  // 去掉直流、收尾淡出，避免喀聲
  let dc = 0;
  for (let i = 0; i < out.length; i++) {
    dc += 0.002 * (out[i] - dc);
    out[i] = (out[i] - dc) * amp;
  }
  return envelope(out, { attack: 0.0005, release: Math.min(0.05, seconds / 4) }, sr);
}

/**
 * FM 鈴聲：sin(2πft + I(t)·sin(2π·ratio·f·t))，I 隨時間衰減，整體再指數衰減。
 * @param {number} freq @param {number} seconds
 * @param {{ratio?: number, index?: number, indexDecay?: number, decay?: number, attack?: number, amp?: number}} [options]
 * @param {number} [sr]
 */
export function fmBell(freq, seconds, { ratio = 3.5, index = 2, indexDecay = 0.2, decay = 0.6, attack = 0.002, amp = 1 } = {}, sr = SAMPLE_RATE) {
  const out = buffer(seconds, sr);
  const w = (TAU * freq) / sr;
  const wm = w * ratio;
  const kd = Math.exp(-1 / (decay * sr));
  const ki = Math.exp(-1 / (indexDecay * sr));
  const a = Math.max(1, Math.round(attack * sr));
  let g = amp;
  let I = index;
  for (let i = 0; i < out.length; i++) {
    out[i] = g * Math.sin(w * i + I * Math.sin(wm * i)) * (i < a ? i / a : 1);
    g *= kd;
    I *= ki;
  }
  return envelope(out, { attack: 0, release: Math.min(0.03, seconds / 4) }, sr);
}

/**
 * 等功率聲像：pan −1 全左、0 中間、1 全右。
 * @param {Float32Array} mono @param {number} pan @returns {[Float32Array, Float32Array]}
 */
export function panned(mono, pan) {
  const a = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
  const l = new Float32Array(mono.length);
  const r = new Float32Array(mono.length);
  const gl = Math.cos(a);
  const gr = Math.sin(a);
  for (let i = 0; i < mono.length; i++) {
    l[i] = mono[i] * gl;
    r[i] = mono[i] * gr;
  }
  return [l, r];
}

/**
 * 簡易殘響（Freeverb 的結構：每聲道 6 個帶阻尼的梳狀 + 3 個全通），回傳加上殘響的新立體聲（長度加 tail 秒）。
 * @param {Float32Array} left @param {Float32Array} right
 * @param {{room?: number, damp?: number, wet?: number, dry?: number, tail?: number}} [options]
 * @param {number} [sr]
 * @returns {[Float32Array, Float32Array]}
 */
export function reverb(left, right, { room = 0.8, damp = 0.35, wet = 0.25, dry = 1, tail = 1.5 } = {}, sr = SAMPLE_RATE) {
  const n = Math.max(left.length, right.length) + Math.round(tail * sr);
  const scale = sr / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1557];
  const alls = [556, 441, 341];
  const feedback = 0.7 + 0.28 * room;
  // 兩聲道的輸入混成一份（Freeverb 也是這樣），各聲道用略為不同長度的梳狀濾波拉開
  const input = new Float32Array(n);
  for (let t = 0; t < n; t++) input[t] = ((t < left.length ? left[t] : 0) + (t < right.length ? right[t] : 0)) * 0.015;
  /** @param {number} spread */
  const channel = (spread) => {
    const out = new Float32Array(n);
    // 逐個梳狀濾波跑完整段（內層迴圈只用區域變數，比逐取樣輪流快很多）
    for (const len of combs) {
      const b = new Float32Array(Math.round((len + spread) * scale));
      let i = 0;
      let s = 0;
      for (let t = 0; t < n; t++) {
        const y = b[i];
        s = y * (1 - damp) + s * damp;
        b[i] = input[t] + s * feedback;
        if (++i === b.length) i = 0;
        out[t] += y;
      }
    }
    for (const len of alls) {
      const ap = new Float32Array(Math.round((len + spread) * scale));
      let j = 0;
      for (let t = 0; t < n; t++) {
        const b = ap[j];
        const y = -out[t] + b;
        ap[j] = out[t] + b * 0.5;
        if (++j === ap.length) j = 0;
        out[t] = y;
      }
    }
    return out;
  };
  const wl = channel(0);
  const wr = channel(23);
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  // Freeverb 的濕聲固定再乘 3
  for (let t = 0; t < n; t++) {
    l[t] = (t < left.length ? left[t] : 0) * dry + wl[t] * wet * 3;
    r[t] = (t < right.length ? right[t] : 0) * dry + wr[t] * wet * 3;
  }
  return [l, r];
}

/** 最大絕對值 @param {Float32Array} buf */
/**
 * 前瞻峰值限制器（各聲道共用一個增益，直接改 channels）：需要的增益 = min(1, ceiling / 峰值)；
 * 先往前看 lookahead 秒取最小值、再取同長度的平均，增益平順地降下來、峰值到的那一刻剛好降到位；
 * 放開時以 release 秒的時間常數慢慢回到 1。loop = true 時當成循環處理（接縫前後一起算，循環點不會突然變大聲）。
 * @param {Float32Array[]} channels
 * @param {{ceiling: number, lookahead?: number, release?: number, loop?: boolean}} options
 * @param {number} [sr]
 * @returns {Float32Array[]}
 */
export function limit(channels, { ceiling, lookahead = 0.005, release = 0.08, loop = false }, sr = SAMPLE_RATE) {
  const n = channels[0].length;
  const L = Math.max(1, Math.round(lookahead * sr));
  const margin = loop ? Math.min(n, 2 * L + Math.round(6 * release * sr)) : 0;
  const m = n + 2 * margin;
  const at = (/** @type {number} */ i) => (loop ? ((((i - margin) % n) + n) % n) : i);
  const need = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const k = at(i);
    let p = 0;
    for (const ch of channels) p = Math.max(p, Math.abs(ch[k]));
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // 往前看的最小值：ahead[i] = min(need[i..i+L])（由右往左掃、單調佇列）
  const ahead = new Float32Array(m);
  const dq = new Int32Array(m);
  let head = 0;
  let tail = 0;
  for (let i = m - 1; i >= 0; i--) {
    while (tail > head && need[dq[tail - 1]] >= need[i]) tail--;
    dq[tail++] = i;
    while (dq[head] > i + L) head++;
    ahead[i] = need[dq[head]];
  }
  // 平均 ahead[i−L..i]：峰值那一格的平均一定不超過它需要的增益；再加上慢慢放開
  const k = 1 - Math.exp(-1 / (release * sr));
  const gain = new Float32Array(m);
  let acc = 0;
  let g = 1;
  for (let i = 0; i < m; i++) {
    acc += ahead[i];
    if (i > L) acc -= ahead[i - L - 1];
    g = Math.min(acc / Math.min(i + 1, L + 1), g + (1 - g) * k);
    gain[i] = g;
  }
  for (let i = margin; i < margin + n; i++) {
    const idx = at(i);
    for (const ch of channels) ch[idx] *= gain[i];
  }
  return channels;
}

export function peakOf(buf) {
  let p = 0;
  for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
  return p;
}

/** 均方根 @param {Float32Array} buf @param {number} [from] @param {number} [to] */
export function rmsOf(buf, from = 0, to = buf.length) {
  let s = 0;
  for (let i = from; i < to; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / Math.max(1, to - from));
}

/** 原地乘上 gain，讓峰值變成 target（全靜音就不動） @param {Float32Array[]} channels @param {number} target */
export function normalize(channels, target) {
  const p = Math.max(...channels.map(peakOf));
  if (p > 0) for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] *= target / p;
  return channels;
}

/**
 * 16 位元 PCM 的 WAV 檔（比對工具與除錯用）。
 * @param {Float32Array[]} channels @param {number} [sr] @returns {Uint8Array}
 */
export function encodeWav(channels, sr = SAMPLE_RATE) {
  const n = Math.max(...channels.map((c) => c.length));
  const ch = channels.length;
  const bytes = new Uint8Array(44 + n * ch * 2);
  const v = new DataView(bytes.buffer);
  const text = (/** @type {number} */ at, /** @type {string} */ s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * ch * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * ch * 2, true);
  v.setUint16(32, ch * 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, n * ch * 2, true);
  let at = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i] ?? 0));
      v.setInt16(at, Math.round(s * 32767), true);
      at += 2;
    }
  }
  return bytes;
}

/** MIDI 音高 → Hz（A4 = 69 = 440 Hz） @param {number} midi */
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
