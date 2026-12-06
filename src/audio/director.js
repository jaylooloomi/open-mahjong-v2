// @ts-check
/**
 * 把聲音時間表接到播放器上：
 *   ReplaySound  劇本重播：照影片秒數放音效與語音（跳時間不補放跳過的），配樂位置與段落跟著影片秒數走，
 *                倍速不是 1× 時配樂先停（避免音高跟著變）。重播每 33 ms 更新一次，所以每次先排好接下來
 *                0.1 秒內的聲音、帶上精確的延遲交給 WebAudio，出聲時間不受更新間隔影響。
 *   LiveSound    一般牌局：每一格畫面的事件與介面變化 → 音效、語音；配樂一直循環，每局配完牌後從頭開始
 *                （完整編制 114 拍後退成輕柔段，照影片）
 * 只呼叫輸出端的 play／speak／startMusic／stopMusic／silence，所以 Node 測試可以換成假的輸出端。
 */
import { LIVE_MUSIC_LEAD, LiveCues, cuesBetween, handMusicForm } from './cues.js';

/** @typedef {import('./cues.js').Cue} Cue */
/** @typedef {import('../core/contracts.js').Frame} Frame */
/** @typedef {import('../core/contracts.js').GameEvent} GameEvent */

/**
 * @typedef {Object} SoundOutput
 * @property {(name: string, options?: {delay?: number, pan?: number, gain?: number}) => void} play
 * @property {(text: string, options?: {seat?: number, delay?: number}) => void} speak
 * @property {(offset?: number, form?: {fullFrom?: number, fullTo?: number}) => void} startMusic
 * @property {() => void} stopMusic
 * @property {() => void} silence
 */

/** 播放中兩次更新之間超過這麼多（影片）秒，視為跳時間，不補放中間的聲音 */
const MAX_STEP = 0.5;

/** 每次更新先排好接下來多少秒（牆鐘）的聲音 */
const LOOKAHEAD = 0.1;

export class ReplaySound {
  /**
   * @param {{output: SoundOutput, cues: Cue[], music: import('./cues.js').MusicPlan}} deps
   *   music：配樂第 0 秒對到影片第幾秒、哪一段是完整編制（cues.js 的 replayMusic）
   */
  constructor({ output, cues, music }) {
    this.output = output;
    this.cues = cues;
    this.music = music;
    /** @type {number|null} 上一次更新的影片秒數 */
    this.last = null;
    /** 已經排到影片第幾秒的聲音 */
    this.scheduled = -Infinity;
    this.playing = false;
    this.musicOn = false;
    /** @type {Array<{time: number, at: number, delay: number, sound?: string, voice?: string}>} 最近排出去的聲音（time = 排的那一刻的影片秒數，delay = 幾秒後出聲） */
    this.fired = [];
  }

  /**
   * 重播狀態改變時呼叫（播放中約每 33 ms 一次，暫停、跳時間、改倍速時各一次）。
   * @param {{time: number, playing: boolean, rate: number}} state
   */
  update({ time, playing, rate }) {
    if (!playing) {
      if (this.playing) {
        this.output.silence();
        if (this.musicOn) this.output.stopMusic();
        this.musicOn = false;
      }
      this.playing = false;
      this.last = time;
      this.scheduled = -Infinity;
      return;
    }
    const jumped = !this.playing || this.last == null || time < this.last || time - this.last > MAX_STEP * Math.max(1, rate);
    if (jumped && this.playing) this.output.silence();
    // 跳時間後不補放跳過的；之後每次只排還沒排過的
    const from = jumped ? time : Math.max(/** @type {number} */ (this.last), this.scheduled);
    const until = time + LOOKAHEAD * rate;
    for (const cue of cuesBetween(this.cues, from, until)) this.fire(cue, time, rate);
    this.scheduled = until;
    const normal = Math.abs(rate - 1) < 1e-9;
    if (normal && (!this.musicOn || (jumped && this.playing))) {
      this.output.startMusic(time - this.music.start, { fullFrom: this.music.fullFrom, fullTo: this.music.fullTo });
      this.musicOn = true;
    } else if (!normal && this.musicOn) {
      this.output.stopMusic();
      this.musicOn = false;
    }
    this.playing = true;
    this.last = time;
  }

  /** @private @param {Cue} cue @param {number} time @param {number} rate */
  fire(cue, time, rate) {
    const delay = Math.max(0, (cue.at - time) / rate);
    if (cue.sound) this.output.play(cue.sound, { delay, pan: cue.pan ?? 0, gain: cue.gain ?? 1 });
    if (cue.voice) this.output.speak(cue.voice, { seat: cue.seat ?? 0, delay });
    this.fired.push({ time, at: cue.at, delay, ...(cue.sound ? { sound: cue.sound } : {}), ...(cue.voice ? { voice: cue.voice } : {}) });
    if (this.fired.length > 400) this.fired.splice(0, this.fired.length - 400);
  }

  dispose() {
    if (this.musicOn) this.output.stopMusic();
    this.output.silence();
    this.musicOn = false;
    this.playing = false;
  }
}

export class LiveSound {
  /** @param {{output: SoundOutput, speed?: () => number}} deps speed：目前牌局倍速（太快時不念語音） */
  constructor({ output, speed = () => 1 }) {
    this.output = output;
    this.speed = speed;
    this.cues = new LiveCues();
    this.active = true;
    this.musicOn = false;
  }

  /** 一般牌局的畫布每畫一格就呼叫 @param {Frame} frame @param {GameEvent[]} events */
  present(frame, events) {
    if (!this.active) return;
    if (frame.ui?.mode === 'headless') {
      this.stop();
      return;
    }
    const voices = this.speed() <= 2;
    for (const cue of this.cues.next(frame, events)) {
      if (cue.sound) this.output.play(cue.sound, { delay: cue.at, pan: cue.pan ?? 0, gain: cue.gain ?? 1 });
      if (cue.voice && voices) this.output.speak(cue.voice, { seat: cue.seat ?? 0, delay: cue.at });
    }
    if (events.some((e) => e.type === 'handStart')) {
      // 新的一局：配樂從循環尾段起播，最後一輪配牌後接到第 0 秒、完整編制（影片每局都這樣）
      this.output.startMusic(-LIVE_MUSIC_LEAD, handMusicForm());
      this.musicOn = true;
    } else if (!this.musicOn) {
      // 從一局中間開始（例如看完重播回來）：只放旋律層，等下一局再從頭
      this.output.startMusic(0, { fullFrom: Infinity });
      this.musicOn = true;
    }
  }

  /** 進入重播或無畫面模式：停掉一般牌局的聲音 */
  suspend() {
    this.active = false;
    this.stop();
    this.cues.reset();
  }

  /** 回到一般牌局（下一格畫面起有聲音） */
  resume() {
    this.active = true;
  }

  stop() {
    if (this.musicOn) this.output.stopMusic();
    this.musicOn = false;
    this.output.silence();
  }
}
