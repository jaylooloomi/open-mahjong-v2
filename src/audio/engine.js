// @ts-check
/**
 * 瀏覽器的聲音輸出（整個專案唯一碰 AudioContext 與 speechSynthesis 的地方）：
 *   - 音效、配樂：把 sfx.js、music.js 算好的取樣放進 AudioBuffer 播放；音樂、音效各一條匯流排，開關只調音量，
 *     所以關掉音樂再打開，位置仍跟著牌局（重播的音樂位置由影片秒數決定）。
 *     配樂的旋律層與節奏層是兩個同時起播的循環，節奏層的音量照段落（完整編制／輕柔段）事先排好開關。
 *   - 報牌、喊聲：瀏覽器內建的中文語音合成（優先 zh-TW；找不到中文語音就不念）。四家用不同音高區分。
 * 瀏覽器規定聲音要由使用者動作啟動：第一次點擊或按鍵時呼叫 unlock()。
 * 沒有 WebAudio 的環境（Node、很舊的瀏覽器）所有方法都安靜地什麼都不做。
 */
import { SAMPLE_RATE } from './dsp.js';
import { renderThemeSteps } from './music.js';
import { SOUND_NAMES, renderSound } from './sfx.js';

/** 四家的聲線（語音合成的音高）：依座位 0..3 */
const SEAT_PITCH = [1.0, 0.82, 1.28, 1.1];

/**
 * 音樂匯流排的音量（相對音效）：照影片第一局量的比例調——牌局空檔裡配樂的整體音量
 * 比摸牌「叮」的主音小約 6 dB（完整編制；輕柔段再小約 5 dB），跟影片的差在 1.5 dB 內。
 */
export const MUSIC_LEVEL = 0.92;

export const DEFAULT_SOUND_SETTINGS = Object.freeze({ music: true, sfx: true, voice: true, volume: 0.7 });

/** @typedef {{music: boolean, sfx: boolean, voice: boolean, volume: number}} SoundSettings */

export class AudioEngine {
  /** @param {{win?: any, settings?: Partial<SoundSettings>}} [options] */
  constructor({ win = globalThis, settings = {} } = {}) {
    this.win = win;
    /** @type {SoundSettings} */
    this.settings = { ...DEFAULT_SOUND_SETTINGS, ...settings };
    /** @type {any} AudioContext */
    this.ctx = null;
    /** @type {any} */ this.master = null;
    /** @type {any} */ this.musicBus = null;
    /** @type {any} */ this.sfxBus = null;
    /** @type {Map<string, any>} 音效名稱 → AudioBuffer */
    this.buffers = new Map();
    /** @type {{melody: any, rhythm: any}|null} 配樂兩層的 AudioBuffer（第一次啟動後才算） */
    this.musicBuffers = null;
    /** @type {{sources: any[], gain: any, rhythmGain: any}|null} 正在播的配樂 */
    this.music = null;
    /** @type {{offset: number, at: number, fullFrom: number, fullTo: number}|null} 想播的配樂位置與段落（配樂還沒算好時先記著，算好後補上經過的時間） */
    this.musicWanted = null;
    /** 配樂正在一步一步算 */
    this.musicRendering = false;
    /** @type {Set<any>} 還在播的音效 */
    this.sources = new Set();
    /** @type {Set<any>} 排著要念的語音計時器 */
    this.timers = new Set();
    /** @type {any} SpeechSynthesisVoice */
    this.voice = null;
    /** @type {Array<{t: number, sound?: string, voice?: string}>} 最近放過的聲音（驗證用，performance.now 毫秒） */
    this.history = [];
  }

  /** 這個瀏覽器能不能出聲 */
  get available() {
    return typeof (this.win.AudioContext ?? this.win.webkitAudioContext) === 'function';
  }

  /** 已經由使用者動作啟動 */
  get unlocked() {
    return this.ctx != null;
  }

  /** 第一次點擊或按鍵時呼叫；之後再呼叫只負責把暫停的 AudioContext 叫醒 @returns {boolean} */
  unlock() {
    const Ctx = this.win.AudioContext ?? this.win.webkitAudioContext;
    if (typeof Ctx !== 'function') return false;
    if (!this.ctx) {
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      // 很多聲音疊在一起時（鞭炮＋配樂＋報牌）用壓縮器壓住，避免破音
      const limiter = ctx.createDynamicsCompressor?.();
      if (limiter) {
        limiter.threshold.value = -10;
        limiter.knee.value = 6;
        limiter.ratio.value = 8;
        this.master.connect(limiter);
        limiter.connect(ctx.destination);
      } else {
        this.master.connect(ctx.destination);
      }
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.applySettings();
      const synth = this.win.speechSynthesis;
      synth?.addEventListener?.('voiceschanged', () => { this.voice = null; });
      // 音效約 0.2 秒、配樂約 1.2 秒才算完：排到這次點擊之後，配樂再分成小步算，不卡住畫面
      this.win.setTimeout(() => {
        for (const name of SOUND_NAMES) this.bufferOf(name);
        this.win.setTimeout(() => this.prepareMusic(), 0);
      }, 0);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume?.();
    return true;
  }

  /** @param {Partial<SoundSettings>} patch */
  setSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    this.applySettings();
    if (!this.settings.voice) this.cancelVoice();
  }

  /** @private */
  applySettings() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.max(0, Math.min(1, this.settings.volume));
    this.master.gain.setTargetAtTime(v * v, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.settings.music ? MUSIC_LEVEL : 0, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx ? 1 : 0, t, 0.03);
  }

  /** 音效的 AudioBuffer（第一次用到才算） @private @param {string} name */
  bufferOf(name) {
    let buf = this.buffers.get(name);
    if (!buf) {
      const data = renderSound(/** @type {import('./sfx.js').SoundName} */ (name));
      buf = this.ctx.createBuffer(1, data.length, SAMPLE_RATE);
      buf.copyToChannel(data, 0);
      this.buffers.set(name, buf);
    }
    return buf;
  }

  /**
   * 放一個音效。
   * @param {string} name @param {{delay?: number, pan?: number, gain?: number}} [options] delay：幾秒後
   */
  play(name, { delay = 0, pan = 0, gain = 1 } = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.settings.sfx || this.settings.volume <= 0) return;
    const src = ctx.createBufferSource();
    src.buffer = this.bufferOf(name);
    let node = src;
    if (gain !== 1) {
      const g = ctx.createGain();
      g.gain.value = gain;
      node.connect(g);
      node = g;
    }
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      node = p;
    }
    node.connect(this.sfxBus);
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
    src.start(ctx.currentTime + Math.max(0, delay));
    this.note({ sound: name }, delay);
  }

  /**
   * 從配樂第 offset 秒開始循環播（已在播就換位置）。配樂位置在 [fullFrom, fullTo) 之間是完整編制（兩層都放），
   * 其他時候只放旋律層；offset 可以是負的（先播循環尾段，|offset| 秒後接到第 0 秒）。
   * @param {number} [offset] @param {{fullFrom?: number, fullTo?: number}} [form] 省略 = 一直是完整編制
   */
  startMusic(offset = 0, { fullFrom = -Infinity, fullTo = Infinity } = {}) {
    this.stopMusic();
    const ctx = this.ctx;
    this.musicWanted = { offset, at: ctx ? ctx.currentTime : 0, fullFrom, fullTo };
    if (!ctx || !this.musicBuffers) return; // 配樂算好後 prepareMusic 會接著播
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.2);
    gain.connect(this.musicBus);
    // 節奏層的開關照配樂位置事先排好：位置 p 在 now + (p − offset) 秒
    const full = (/** @type {number} */ p) => p >= fullFrom && p < fullTo;
    const rhythmGain = ctx.createGain();
    rhythmGain.gain.setValueAtTime(full(offset) ? 1 : 0, now);
    for (const p of [fullFrom, fullTo]) {
      if (Number.isFinite(p) && p > offset) rhythmGain.gain.setTargetAtTime(full(p) ? 1 : 0, now + (p - offset), 0.03);
    }
    rhythmGain.connect(gain);
    const dur = this.musicBuffers.melody.duration;
    const at = ((offset % dur) + dur) % dur;
    const sources = [[this.musicBuffers.melody, gain], [this.musicBuffers.rhythm, rhythmGain]].map(([buf, out]) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(out);
      src.start(now, at);
      return src;
    });
    this.music = { sources, gain, rhythmGain };
  }

  stopMusic() {
    this.musicWanted = null;
    const m = this.music;
    this.music = null;
    if (!m || !this.ctx) return;
    const t = this.ctx.currentTime;
    m.gain.gain.cancelScheduledValues(t);
    m.gain.gain.setValueAtTime(m.gain.gain.value, t);
    m.gain.gain.linearRampToValueAtTime(0, t + 0.12);
    for (const src of m.sources) src.stop(t + 0.15);
  }

  /** 配樂正在播（或算好就會播） */
  get musicPlaying() {
    return this.music != null || this.musicWanted != null;
  }

  /** @private */
  prepareMusic() {
    if (this.musicBuffers || this.musicRendering || !this.ctx) return;
    this.musicRendering = true;
    // 一次算完約 1.2 秒會卡住畫面：一步一步算（每步最多約 0.2 秒），每步之間把執行緒還給瀏覽器
    const steps = renderThemeSteps();
    const step = () => {
      const next = steps.next();
      if (!next.done) {
        this.win.setTimeout(step, 0);
        return;
      }
      this.musicRendering = false;
      const theme = next.value;
      const stem = (/** @type {import('./music.js').Stem} */ s) => {
        const buf = this.ctx.createBuffer(2, s.left.length, theme.sampleRate);
        buf.copyToChannel(s.left, 0);
        buf.copyToChannel(s.right, 1);
        return buf;
      };
      this.musicBuffers = { melody: stem(theme.melody), rhythm: stem(theme.rhythm) };
      const want = this.musicWanted;
      if (want) this.startMusic(want.offset + (this.ctx.currentTime - want.at), { fullFrom: want.fullFrom, fullTo: want.fullTo });
    };
    step();
  }

  /**
   * 念一段字（報牌、喊聲）。新的會蓋掉還沒念完的，語音才跟得上畫面。
   * @param {string} text @param {{seat?: number, delay?: number}} [options]
   */
  speak(text, { seat = 0, delay = 0 } = {}) {
    const synth = this.win.speechSynthesis;
    const Utterance = this.win.SpeechSynthesisUtterance;
    if (!this.ctx || !synth || typeof Utterance !== 'function' || !this.settings.voice || this.settings.volume <= 0) return;
    const go = () => {
      const voice = this.pickVoice();
      if (!voice || !this.settings.voice) return;
      const u = new Utterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 1.15;
      u.pitch = SEAT_PITCH[seat] ?? 1;
      u.volume = Math.min(1, this.settings.volume * 1.25);
      if (synth.speaking || synth.pending) {
        synth.cancel();
        // Chrome 剛 cancel 就 speak 有時不出聲，隔一下再念
        this.later(() => synth.speak(u), 0.03);
      } else {
        synth.speak(u);
      }
      this.note({ voice: text }, 0);
    };
    if (delay > 0) this.later(go, delay);
    else go();
  }

  /** @private @param {() => void} fn @param {number} seconds */
  later(fn, seconds) {
    const id = this.win.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, seconds * 1000);
    this.timers.add(id);
  }

  /** 找中文語音：zh-TW 優先，其次普通話，最後任何中文 @private */
  pickVoice() {
    if (this.voice) return this.voice;
    const list = /** @type {any[]} */ (this.win.speechSynthesis?.getVoices?.() ?? []);
    const lang = (/** @type {any} */ v) => String(v.lang ?? '').toLowerCase().replace('_', '-');
    this.voice = list.find((v) => lang(v) === 'zh-tw')
      ?? list.find((v) => /^zh-(cn|hans|sg)/.test(lang(v)))
      ?? list.find((v) => lang(v).startsWith('zh') && !/hk|yue/.test(lang(v)))
      ?? list.find((v) => lang(v).startsWith('zh'))
      ?? null;
    return this.voice;
  }

  /** 語音合成用的聲音名稱（沒有中文語音時為 null） */
  get voiceName() {
    return this.pickVoice()?.name ?? null;
  }

  /** 取消排著的與正在念的語音 */
  cancelVoice() {
    for (const id of this.timers) this.win.clearTimeout(id);
    this.timers.clear();
    this.win.speechSynthesis?.cancel?.();
  }

  /** 停掉所有音效與語音（配樂不動） */
  silence() {
    this.cancelVoice();
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        /* 還沒開始或已經停了 */
      }
    }
    this.sources.clear();
  }

  /** @private @param {{sound?: string, voice?: string}} what @param {number} delay */
  note(what, delay) {
    this.history.push({ t: (this.win.performance?.now?.() ?? Date.now()) + delay * 1000, ...what });
    if (this.history.length > 200) this.history.splice(0, this.history.length - 200);
  }

  /** 目前狀態（給 window.sandbox.audio 與驗證用） */
  state() {
    return {
      available: this.available,
      unlocked: this.unlocked,
      context: this.ctx?.state ?? null,
      sampleRate: this.ctx?.sampleRate ?? null,
      musicReady: this.musicBuffers != null,
      musicPlaying: this.music != null,
      // 節奏層目前的音量（1 = 完整編制、0 = 輕柔段；瀏覽器回報的是正在算的那一格的值）
      musicFull: this.music ? Math.round(this.music.rhythmGain.gain.value * 100) / 100 : null,
      soundsReady: this.buffers.size,
      voice: this.ctx ? this.voiceName : null,
      settings: { ...this.settings },
    };
  }
}
