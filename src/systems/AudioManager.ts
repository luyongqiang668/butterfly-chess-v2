/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;

export type AudioThemeId = 'fruit' | 'pet' | 'guochao' | 'dessert';
export type AudioMood = 'lobby' | 'game' | 'urgent' | 'room';

type FallbackSfxKey = 'tap' | 'select' | 'move' | 'capture' | 'victory' | 'defeat' | 'coin' | 'join';

/**
 * Tiny 10ms silent PCM WAV used to switch iOS WKWebView / WeChat into Playback audio session.
 */
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAgICAgICAgICAgICAgICA';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function encodeMonoWavDataUri(samples: Float32Array, sampleRate = 22050): string {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

/**
 * Physical wood-clack WAV fallback for environments where WebAudio is blocked.
 */
function synthWoodClackWav(f1: number, f2: number, durationSec: number, volume = 0.72): string {
  const sr = 22050;
  const len = Math.max(1, Math.floor(sr * durationSec));
  const data = new Float32Array(len);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const attack = Math.min(1, t / 0.002);
    const body = Math.sin(2 * Math.PI * f1 * t) * Math.exp(-t * 42);
    const overtone = Math.sin(2 * Math.PI * f2 * t) * Math.exp(-t * 72) * 0.52;
    const snap = rand() * Math.exp(-t * 160) * 0.25;
    data[i] = (body + overtone + snap) * attack * volume;
  }
  return encodeMonoWavDataUri(data, sr);
}

function synthChordArpWav(midis: number[], stepSec: number, noteSec: number, volume = 0.55): string {
  const sr = 22050;
  const totalSec = stepSec * (midis.length - 1) + noteSec;
  const len = Math.max(1, Math.floor(sr * totalSec));
  const data = new Float32Array(len);
  midis.forEach((m, idx) => {
    const f = midiToFreq(m);
    const startIdx = Math.floor(idx * stepSec * sr);
    const noteLen = Math.floor(noteSec * sr);
    for (let i = 0; i < noteLen && startIdx + i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 7.5);
      const val =
        (Math.sin(2 * Math.PI * f * t) +
          0.32 * Math.sin(4 * Math.PI * f * t) +
          0.1 * Math.sin(6 * Math.PI * f * t)) *
        env *
        volume;
      data[startIdx + i] += val;
    }
  });
  return encodeMonoWavDataUri(data, sr);
}

interface ThemeBgmScore {
  bpmLobby: number;
  bpmGame: number;
  bpmUrgent: number;
  instrument: 'marimba' | 'kalimba' | 'guzheng' | 'celesta';
  /** 32 eighth-note steps (4 bars * 8) of melody MIDI notes (0 = rest) */
  melodyA: readonly number[];
  melodyB: readonly number[];
  /** 8 half-bar chords (array of MIDI notes) */
  chords: readonly (readonly number[])[];
  /** 16 quarter-note bass line MIDI notes (0 = rest) */
  bass: readonly number[];
}

/**
 * 4 richly voiced, theme-specific musical arrangements (A + B sections = 8-bar evolving loop)
 * tailored to the visual worlds of Butterfly Chess 2.0:
 * - fruit:   Sunny Tropical Wooden Marimba (C Major Pentatonic — playful & fresh)
 * - pet:     Cozy Forest Kalimba & Rhodes (F Major Pentatonic — whimsical & warm)
 * - guochao: Refined Palace Guzheng & Bamboo Flute (D Chinese Pentatonic — elegant & serene)
 * - dessert: Sparkling Café Celesta & Music Box (G Major — sweet & airy)
 */
const THEME_SCORES: Record<AudioThemeId, ThemeBgmScore> = {
  fruit: {
    bpmLobby: 102,
    bpmGame: 112,
    bpmUrgent: 128,
    instrument: 'marimba',
    // C5=72, D5=74, E5=76, G5=79, A5=81, C6=84
    melodyA: [
      76, 0, 79, 76, 74, 0, 72, 0,
      74, 76, 79, 0, 81, 0, 79, 0,
      84, 0, 81, 79, 76, 0, 74, 72,
      74, 0, 76, 74, 72, 0, 0, 0,
    ],
    melodyB: [
      79, 0, 81, 84, 81, 0, 79, 0,
      76, 79, 81, 79, 76, 0, 74, 0,
      72, 74, 76, 79, 81, 0, 79, 76,
      74, 76, 79, 74, 72, 0, 0, 0,
    ],
    chords: [
      [60, 64, 67], // C
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [55, 59, 62], // G
      [60, 64, 67], // C
      [57, 60, 64], // Am
      [50, 53, 57], // Dm
      [55, 59, 62], // G
    ],
    bass: [48, 0, 55, 0, 45, 0, 52, 0, 41, 0, 48, 0, 43, 0, 50, 0],
  },
  pet: {
    bpmLobby: 98,
    bpmGame: 108,
    bpmUrgent: 124,
    instrument: 'kalimba',
    // F Major Pentatonic: F5=77, G5=79, A5=81, C6=84, D6=86
    melodyA: [
      77, 0, 81, 0, 79, 77, 74, 0,
      72, 74, 77, 0, 81, 0, 79, 0,
      84, 0, 81, 79, 77, 0, 74, 0,
      72, 77, 79, 74, 77, 0, 0, 0,
    ],
    melodyB: [
      81, 84, 86, 0, 84, 81, 79, 0,
      77, 79, 81, 0, 79, 77, 74, 0,
      77, 0, 81, 84, 81, 79, 77, 74,
      72, 74, 79, 77, 77, 0, 0, 0,
    ],
    chords: [
      [53, 57, 60], // F
      [50, 53, 57], // Dm
      [58, 62, 65], // Bb
      [55, 58, 62], // Gm7 -> C
      [53, 57, 60], // F
      [57, 60, 64], // Am
      [58, 62, 65], // Bb
      [60, 64, 67], // C
    ],
    bass: [41, 0, 48, 0, 46, 0, 53, 0, 41, 0, 45, 0, 46, 0, 48, 0],
  },
  guochao: {
    bpmLobby: 86,
    bpmGame: 96,
    bpmUrgent: 112,
    instrument: 'guzheng',
    // D Chinese Pentatonic (宫商角徵羽): D5=74, E5=76, F#5=78, A5=81, B5=83, D6=86
    melodyA: [
      81, 0, 78, 76, 74, 0, 76, 78,
      81, 0, 83, 81, 78, 0, 0, 0,
      86, 0, 83, 81, 78, 76, 74, 0,
      76, 78, 81, 76, 74, 0, 0, 0,
    ],
    melodyB: [
      74, 76, 78, 81, 83, 0, 86, 0,
      83, 81, 78, 76, 78, 0, 81, 0,
      86, 83, 81, 78, 81, 78, 76, 74,
      71, 74, 76, 78, 74, 0, 0, 0,
    ],
    chords: [
      [50, 57, 62], // D5
      [47, 54, 59], // Bm
      [43, 50, 55], // G
      [45, 52, 57], // A
      [50, 57, 62], // D5
      [47, 54, 59], // Bm
      [45, 52, 57], // A
      [50, 57, 62], // D5
    ],
    bass: [38, 0, 45, 0, 47, 0, 42, 0, 43, 0, 45, 0, 38, 0, 45, 0],
  },
  dessert: {
    bpmLobby: 96,
    bpmGame: 106,
    bpmUrgent: 120,
    instrument: 'celesta',
    // G Major: G5=79, A5=81, B5=83, D6=86, E6=88, G6=91
    melodyA: [
      83, 0, 86, 83, 81, 0, 79, 0,
      81, 83, 86, 0, 88, 0, 86, 0,
      91, 0, 88, 86, 83, 0, 81, 79,
      81, 0, 83, 81, 79, 0, 0, 0,
    ],
    melodyB: [
      86, 88, 91, 0, 88, 86, 83, 0,
      81, 83, 86, 83, 81, 0, 79, 0,
      79, 81, 83, 86, 88, 0, 86, 83,
      81, 83, 86, 81, 79, 0, 0, 0,
    ],
    chords: [
      [55, 59, 62], // G
      [52, 55, 59], // Em
      [48, 52, 55], // C
      [50, 54, 57], // D
      [55, 59, 62], // G
      [52, 55, 59], // Em
      [48, 52, 55], // C
      [50, 54, 57], // D
    ],
    bass: [43, 0, 50, 0, 40, 0, 47, 0, 48, 0, 55, 0, 50, 0, 43, 0],
  },
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private silentAudio: HTMLAudioElement | null = null;
  private iosSessionPrimed = false;
  private fallbackUris: Partial<Record<FallbackSfxKey, string>> = {};

  private currentTheme: AudioThemeId = 'fruit';
  private currentMood: AudioMood = 'lobby';
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;
  private bgmNextNoteTime = 0;
  private bgmDuckUntil = 0;
  private pageHidden = false;

  public enabled = true; // SFX toggle
  public bgmEnabled = true; // Background music toggle

  constructor() {
    this.setupWeChatAndMobileUnlock();
  }

  private setupWeChatAndMobileUnlock(): void {
    if (typeof wx !== 'undefined') {
      if (typeof wx.setInnerAudioOption === 'function') {
        try {
          wx.setInnerAudioOption({ obeyMuteSwitch: false });
        } catch {
          // ignore
        }
      }
      if (typeof wx.onHide === 'function') {
        wx.onHide(() => {
          this.pageHidden = true;
          this.stopBgmScheduler();
        });
      }
      if (typeof wx.onShow === 'function') {
        wx.onShow(() => {
          this.pageHidden = false;
          if (this.ctx && (this.enabled || this.bgmEnabled)) {
            if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
            if (this.bgmEnabled) this.ensureBgmScheduler();
          }
        });
      }
    }

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    this.enablePlaybackAudioSession();

    const onGesture = () => {
      if (this.enabled || this.bgmEnabled) {
        this.unlock();
      }
    };

    const events = ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click'];
    for (const ev of events) {
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    }

    document.addEventListener('WeixinJSBridgeReady', () => {
      if (this.enabled || this.bgmEnabled) this.unlock();
    });

    document.addEventListener('visibilitychange', () => {
      this.pageHidden = Boolean(document.hidden);
      if (this.pageHidden) {
        this.stopBgmScheduler();
      } else if (this.ctx && (this.enabled || this.bgmEnabled)) {
        if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
        if (this.bgmEnabled) this.ensureBgmScheduler();
      }
    });

    window.addEventListener('pageshow', () => {
      this.pageHidden = false;
      if (this.ctx && (this.enabled || this.bgmEnabled)) {
        if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
        if (this.bgmEnabled) this.ensureBgmScheduler();
      }
    });
  }

  private enablePlaybackAudioSession(): void {
    try {
      const nav = navigator as any;
      if (nav && nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // ignore
    }
  }

  private createOrGetContext(): AudioContext | null {
    if (!this.ctx) {
      if (typeof wx !== 'undefined' && typeof wx.createWebAudioContext === 'function') {
        this.ctx = wx.createWebAudioContext();
      } else if (typeof window !== 'undefined') {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (AC) {
          try {
            this.ctx = new AC();
          } catch {
            this.ctx = null;
          }
        }
      }

      if (this.ctx) {
        try {
          const sfx = this.ctx.createGain();
          sfx.gain.value = 1.0;

          const bgm = this.ctx.createGain();
          bgm.gain.value = this.bgmEnabled ? 0.24 : 0.0001;

          // Warm low-pass on BGM bus so music sits softly behind crisp tabletop SFX
          const bgmWarmth = this.ctx.createBiquadFilter();
          bgmWarmth.type = 'lowpass';
          bgmWarmth.frequency.value = 3400;
          bgmWarmth.Q.value = 0.6;
          bgm.connect(bgmWarmth);

          if (typeof this.ctx.createDynamicsCompressor === 'function') {
            const comp = this.ctx.createDynamicsCompressor();
            comp.threshold.value = -10;
            comp.knee.value = 14;
            comp.ratio.value = 4;
            comp.attack.value = 0.004;
            comp.release.value = 0.14;
            sfx.connect(comp);
            bgmWarmth.connect(comp);
            comp.connect(this.ctx.destination);
          } else {
            sfx.connect(this.ctx.destination);
            bgmWarmth.connect(this.ctx.destination);
          }

          this.sfxBus = sfx;
          this.bgmBus = bgm;
          this.noiseBuf = this.buildNoiseBuffer(this.ctx);
        } catch {
          this.sfxBus = null;
          this.bgmBus = null;
        }
      }
    }
    return this.ctx;
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    try {
      const sr = ctx.sampleRate || 22050;
      const len = Math.floor(sr * 0.25);
      const buf = ctx.createBuffer(1, len, sr);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      return buf;
    } catch {
      return null;
    }
  }

  /**
   * Update active theme & scene mood so BGM timbre and tempo match the game scene.
   */
  setSceneContext(theme: AudioThemeId, mood: AudioMood): void {
    const changed = this.currentTheme !== theme || this.currentMood !== mood;
    this.currentTheme = theme;
    this.currentMood = mood;
    if (changed && this.bgmEnabled && this.ctx && this.ctx.state === 'running') {
      this.ensureBgmScheduler();
    }
  }

  setBgmEnabled(on: boolean): void {
    this.bgmEnabled = on;
    if (this.bgmBus && this.ctx) {
      const now = this.ctx.currentTime;
      this.bgmBus.gain.cancelScheduledValues(now);
      this.bgmBus.gain.setTargetAtTime(on ? 0.24 : 0.0001, now, 0.08);
    }
    if (on) {
      this.unlock();
      this.ensureBgmScheduler();
    } else {
      this.stopBgmScheduler();
    }
  }

  unlock(): void {
    if (!this.enabled && !this.bgmEnabled) return;
    this.enablePlaybackAudioSession();

    const ctx = this.createOrGetContext();
    if (ctx) {
      if (ctx.state !== 'running') {
        ctx
          .resume()
          .then(() => {
            if (this.bgmEnabled && !this.pageHidden) this.ensureBgmScheduler();
          })
          .catch(() => {});
      } else if (this.bgmEnabled && !this.pageHidden) {
        this.ensureBgmScheduler();
      }
      try {
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // ignore
      }
    }

    if (!this.iosSessionPrimed && typeof Audio !== 'undefined') {
      try {
        if (!this.silentAudio) {
          const el = new Audio(SILENT_WAV_URI);
          el.setAttribute('playsinline', 'true');
          el.setAttribute('webkit-playsinline', 'true');
          el.volume = 0.01;
          this.silentAudio = el;
        }
        const p = this.silentAudio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            this.iosSessionPrimed = true;
          }).catch(() => {});
        } else {
          this.iosSessionPrimed = true;
        }
      } catch {
        // ignore
      }
    }
  }

  // ==================== SCENE-ADAPTIVE BGM SCHEDULER ====================

  private ensureBgmScheduler(): void {
    if (!this.bgmEnabled || this.pageHidden || typeof setInterval === 'undefined') return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.bgmTimer !== null) return;

    this.bgmNextNoteTime = ctx.currentTime + 0.08;
    this.bgmTimer = setInterval(() => this.tickBgmScheduler(), 60);
  }

  private stopBgmScheduler(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private tickBgmScheduler(): void {
    if (!this.bgmEnabled || this.pageHidden || !this.ctx || this.ctx.state !== 'running') {
      this.stopBgmScheduler();
      return;
    }
    const ctx = this.ctx;
    const out = this.bgmBus ?? ctx.destination;
    const score = THEME_SCORES[this.currentTheme] ?? THEME_SCORES.fruit;
    const bpm =
      this.currentMood === 'urgent'
        ? score.bpmUrgent
        : this.currentMood === 'game'
          ? score.bpmGame
          : score.bpmLobby;
    const eighthSec = 60 / bpm / 2;

    // Reset clock cleanly if tab lagged
    if (this.bgmNextNoteTime < ctx.currentTime - 0.5) {
      this.bgmNextNoteTime = ctx.currentTime + 0.05;
    }

    while (this.bgmNextNoteTime < ctx.currentTime + 0.16) {
      const t = this.bgmNextNoteTime;
      const stepInLoop = this.bgmStep % 64; // 32 steps A + 32 steps B
      const isB = stepInLoop >= 32;
      const idx = stepInLoop % 32;
      const duck = ctx.currentTime < this.bgmDuckUntil ? 0.35 : 1.0;

      // 1. Melodic Lead Voice
      const melodyNote = isB ? score.melodyB[idx] : score.melodyA[idx];
      if (melodyNote > 0) {
        this.playBgmLeadNote(ctx, out, score.instrument, midiToFreq(melodyNote), t, eighthSec * 1.9, 0.42 * duck);
      }

      // 2. Warm Chord Pad every 4 eighth notes (half bar)
      if (idx % 4 === 0) {
        const chordIdx = Math.floor(idx / 4) % score.chords.length;
        const chord = score.chords[chordIdx];
        const padGain = (this.currentMood === 'lobby' || this.currentMood === 'room' ? 0.16 : 0.13) * duck;
        this.playBgmChordPad(ctx, out, chord, t, eighthSec * 3.8, padGain);
      }

      // 3. Soft Plucked Bass every 2 eighth notes (quarter note)
      if (idx % 2 === 0) {
        const bassMidi = score.bass[Math.floor(idx / 2) % score.bass.length];
        if (bassMidi > 0) {
          this.playBgmBassNote(ctx, out, midiToFreq(bassMidi), t, eighthSec * 1.7, 0.24 * duck);
        }
      }

      // 4. Gentle Tabletop Woodblock / Brush Groove during gameplay & room
      if (this.currentMood === 'game' || this.currentMood === 'urgent') {
        if (idx % 4 === 2) {
          this.playSoftWoodPerc(ctx, out, t, score.instrument === 'guzheng' ? 920 : 1220, 0.11 * duck);
        } else if (this.currentMood === 'urgent' && idx % 2 === 1) {
          this.playSoftWoodPerc(ctx, out, t, 1580, 0.07 * duck);
        }
      } else if (this.currentMood === 'room' && idx % 8 === 4) {
        this.playSoftWoodPerc(ctx, out, t, 1080, 0.08 * duck);
      }

      this.bgmNextNoteTime += eighthSec;
      this.bgmStep = (this.bgmStep + 1) % 64;
    }
  }

  private playBgmLeadNote(
    ctx: AudioContext,
    out: AudioNode,
    inst: ThemeBgmScore['instrument'],
    freq: number,
    t: number,
    dur: number,
    vol: number
  ): void {
    // Primary body
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = inst === 'guzheng' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, t);

    // Subtle acoustic pitch bloom on guzheng / kalimba pluck
    if (inst === 'guzheng') {
      osc.frequency.setValueAtTime(freq * 1.008, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.035);
    }

    const attack = inst === 'celesta' ? 0.004 : 0.008;
    const decay = inst === 'guzheng' ? dur * 1.35 : inst === 'celesta' ? dur * 1.2 : dur * 0.9;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);

    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.03);

    // Characteristic instrument overtone harmonic
    const over = ctx.createOscillator();
    const og = ctx.createGain();
    over.type = 'sine';
    const ratio = inst === 'marimba' ? 4.0 : inst === 'celesta' ? 3.0 : 2.0;
    over.frequency.setValueAtTime(freq * ratio, t);
    const overVol = inst === 'celesta' ? vol * 0.34 : inst === 'guzheng' ? vol * 0.42 : vol * 0.24;
    const overDecay = inst === 'marimba' ? 0.08 : decay * 0.55;
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(overVol, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, t + overDecay);

    over.connect(og);
    og.connect(out);
    over.start(t);
    over.stop(t + overDecay + 0.02);
  }

  private playBgmChordPad(
    ctx: AudioContext,
    out: AudioNode,
    midis: readonly number[],
    t: number,
    dur: number,
    vol: number
  ): void {
    const perNote = vol / Math.max(1, midis.length);
    for (const m of midis) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(m), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(perNote, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    }
  }

  private playBgmBassNote(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    t: number,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private playSoftWoodPerc(ctx: AudioContext, out: AudioNode, t: number, freq: number, vol: number): void {
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.setValueAtTime(5.5, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + 0.055);
  }

  private duckBgm(sec: number): void {
    if (this.ctx) {
      this.bgmDuckUntil = Math.max(this.bgmDuckUntil, this.ctx.currentTime + sec);
    }
  }

  // ==================== PHYSICAL FOLEY SFX ENGINE ====================

  private getSfxOut(ctx: AudioContext): AudioNode {
    return this.sfxBus ?? ctx.destination;
  }

  private getFallbackUri(key: FallbackSfxKey): string | null {
    if (typeof btoa === 'undefined') return null;
    if (!this.fallbackUris[key]) {
      switch (key) {
        case 'tap':
          this.fallbackUris[key] = synthWoodClackWav(820, 1640, 0.055, 0.55);
          break;
        case 'select':
          this.fallbackUris[key] = synthWoodClackWav(580, 1180, 0.075, 0.65);
          break;
        case 'move':
          this.fallbackUris[key] = synthWoodClackWav(380, 860, 0.09, 0.82);
          break;
        case 'capture':
          this.fallbackUris[key] = synthChordArpWav([72, 76, 79], 0.03, 0.22, 0.58);
          break;
        case 'coin':
          this.fallbackUris[key] = synthChordArpWav([83, 88], 0.035, 0.16, 0.55);
          break;
        case 'join':
          this.fallbackUris[key] = synthChordArpWav([72, 76, 79, 84], 0.055, 0.22, 0.55);
          break;
        case 'victory':
          this.fallbackUris[key] = synthChordArpWav([72, 76, 79, 84, 88], 0.075, 0.34, 0.52);
          break;
        case 'defeat':
          this.fallbackUris[key] = synthChordArpWav([76, 74, 72, 67], 0.1, 0.28, 0.48);
          break;
      }
    }
    return this.fallbackUris[key] ?? null;
  }

  private playHtmlFallback(key: FallbackSfxKey): void {
    if (!this.enabled || typeof Audio === 'undefined') return;
    const uri = this.getFallbackUri(key);
    if (!uri) return;
    try {
      const a = new Audio(uri);
      a.setAttribute('playsinline', 'true');
      a.setAttribute('webkit-playsinline', 'true');
      a.volume = 0.85;
      a.play().catch(() => {});
    } catch {
      // ignore
    }
  }

  private runSynth(fallbackKey: FallbackSfxKey, synthFn: (ctx: AudioContext, out: AudioNode) => void): void {
    if (!this.enabled) return;
    const ctx = this.createOrGetContext();
    if (!ctx) {
      this.playHtmlFallback(fallbackKey);
      return;
    }

    const out = this.getSfxOut(ctx);
    if (ctx.state === 'running') {
      try {
        synthFn(ctx, out);
      } catch {
        this.playHtmlFallback(fallbackKey);
      }
      return;
    }

    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this.bgmEnabled && !this.pageHidden) this.ensureBgmScheduler();
          if (ctx.state === 'running') {
            try {
              synthFn(ctx, out);
            } catch {
              this.playHtmlFallback(fallbackKey);
            }
          } else {
            this.playHtmlFallback(fallbackKey);
          }
        }).catch(() => this.playHtmlFallback(fallbackKey));
      } else {
        this.playHtmlFallback(fallbackKey);
      }
    } catch {
      this.playHtmlFallback(fallbackKey);
    }
  }

  private playFilteredStrike(
    ctx: AudioContext,
    out: AudioNode,
    t: number,
    centerFreq: number,
    q: number,
    dur: number,
    vol: number
  ): void {
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, t);
    filter.Q.setValueAtTime(q, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  /**
   * Soft tactile wooden UI button click (no harsh electronic beep!).
   */
  playTap(): void {
    this.runSynth('tap', (ctx, out) => {
      const now = ctx.currentTime;
      this.playFilteredStrike(ctx, out, now, 1850, 3.2, 0.032, 0.34);

      const wood = ctx.createOscillator();
      const g = ctx.createGain();
      wood.type = 'sine';
      wood.frequency.setValueAtTime(760, now);
      wood.frequency.exponentialRampToValueAtTime(520, now + 0.04);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
      wood.connect(g);
      g.connect(out);
      wood.start(now);
      wood.stop(now + 0.055);
    });
  }

  /**
   * Warm acoustic pick-up sound when lifting a piece out of its carved wooden socket.
   */
  playSelect(): void {
    this.runSynth('select', (ctx, out) => {
      const now = ctx.currentTime;
      this.playFilteredStrike(ctx, out, now, 1400, 4.0, 0.028, 0.24);

      const pop = ctx.createOscillator();
      const g = ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(420, now);
      pop.frequency.exponentialRampToValueAtTime(660, now + 0.055);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      pop.connect(g);
      g.connect(out);
      pop.start(now);
      pop.stop(now + 0.08);
    });
  }

  /**
   * Authentic physical hardwood / jade clack ("哒！") when a piece settles into a carved socket.
   */
  playMove(): void {
    this.runSynth('move', (ctx, out) => {
      const now = ctx.currentTime;
      const isJade = this.currentTheme === 'guochao';
      const isCeramic = this.currentTheme === 'dessert';

      // 1. Physical contact impact transient (filtered noise burst)
      this.playFilteredStrike(ctx, out, now, isCeramic ? 2600 : isJade ? 2200 : 1550, 3.8, 0.036, 0.45);

      // 2. Primary wooden/stone resonator mode
      const m1 = ctx.createOscillator();
      const g1 = ctx.createGain();
      m1.type = 'sine';
      m1.frequency.setValueAtTime(isJade ? 520 : isCeramic ? 620 : 390, now);
      m1.frequency.exponentialRampToValueAtTime(isJade ? 460 : 210, now + 0.065);
      g1.gain.setValueAtTime(0.001, now);
      g1.gain.linearRampToValueAtTime(0.46, now + 0.002);
      g1.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      m1.connect(g1);
      g1.connect(out);
      m1.start(now);
      m1.stop(now + 0.09);

      // 3. Secondary hollow cavity harmonic
      const m2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      m2.type = 'triangle';
      m2.frequency.setValueAtTime(isJade ? 1320 : isCeramic ? 1580 : 880, now);
      m2.frequency.exponentialRampToValueAtTime(isJade ? 1180 : 520, now + 0.045);
      g2.gain.setValueAtTime(0.001, now);
      g2.gain.linearRampToValueAtTime(0.24, now + 0.002);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      m2.connect(g2);
      g2.connect(out);
      m2.start(now);
      m2.stop(now + 0.06);
    });
  }

  /**
   * Theme-matched acoustic combo-capture chime (Marimba / Pop / Jade / Porcelain).
   */
  playCapture(comboCount: number, style: 'splash' | 'pop' | 'jade' | 'chime'): void {
    this.runSynth('capture', (ctx, out) => {
      const now = ctx.currentTime;
      const scale =
        style === 'jade'
          ? [74, 76, 78, 81, 83, 86, 88] // D Chinese Pentatonic
          : [72, 74, 76, 79, 81, 84, 86]; // C Major Pentatonic
      const rootMidi = scale[Math.min(Math.max(comboCount - 1, 0), scale.length - 1)];
      const rootFreq = midiToFreq(rootMidi);

      // Tactile wooden capture snap first
      this.playFilteredStrike(ctx, out, now, style === 'chime' ? 2800 : 1750, 4.2, 0.04, 0.36);

      // Warm resonant chordal chime
      const chordIntervals = comboCount >= 3 ? [0, 4, 7, 12] : comboCount === 2 ? [0, 7, 12] : [0, 7];
      chordIntervals.forEach((semi, idx) => {
        const f = rootFreq * Math.pow(2, semi / 12);
        const st = now + idx * 0.022;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = style === 'jade' || style === 'chime' ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, st);
        const amp = (idx === 0 ? 0.38 : 0.22) * (style === 'jade' ? 1.05 : 1.0);
        const dur = style === 'jade' || style === 'chime' ? 0.36 : 0.26;
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(amp, st + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, st + dur);
        osc.connect(g);
        g.connect(out);
        osc.start(st);
        osc.stop(st + dur + 0.02);
      });

      // Soft warm bottom thump
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(240, now);
      sub.frequency.exponentialRampToValueAtTime(95, now + 0.075);
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.32, now + 0.003);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      sub.connect(sg);
      sg.connect(out);
      sub.start(now);
      sub.stop(now + 0.1);
    });
  }

  /**
   * Cheerful room-join bell chime when a WeChat friend enters the team-up room!
   */
  playRoomJoin(): void {
    this.runSynth('join', (ctx, out) => {
      const now = ctx.currentTime;
      const notes = [72, 76, 79, 84];
      notes.forEach((m, idx) => {
        const t = now + idx * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(m), t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.28, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    });
  }

  playVictory(): void {
    this.duckBgm(1.2);
    this.runSynth('victory', (ctx, out) => {
      const now = ctx.currentTime;
      const notes = this.currentTheme === 'guochao' ? [74, 78, 81, 86, 90] : [72, 76, 79, 84, 88];
      notes.forEach((m, idx) => {
        const t = now + idx * 0.075;
        const f = midiToFreq(m);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.32, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.48);

        // Shimmer harmonic on top
        const bell = ctx.createOscillator();
        const bg = ctx.createGain();
        bell.type = 'sine';
        bell.frequency.setValueAtTime(f * 2, t);
        bg.gain.setValueAtTime(0.001, t);
        bg.gain.linearRampToValueAtTime(0.14, t + 0.006);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        bell.connect(bg);
        bg.connect(out);
        bell.start(t);
        bell.stop(t + 0.36);
      });
    });
  }

  playDefeat(): void {
    this.duckBgm(0.9);
    this.runSynth('defeat', (ctx, out) => {
      const now = ctx.currentTime;
      const notes = [76, 74, 72, 67];
      notes.forEach((m, idx) => {
        const t = now + idx * 0.11;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(m), t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.28, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.35);
      });
    });
  }

  playUnlock(): void {
    this.duckBgm(0.8);
    this.runSynth('victory', (ctx, out) => {
      const now = ctx.currentTime;
      const notes = [74, 78, 81, 86];
      notes.forEach((m, idx) => {
        const t = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(m), t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.32, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.32);
      });
    });
  }

  /**
   * Crisp dual-partial metallic gold coin clink!
   */
  playCoinPop(stepIndex: number, pitchStepUp = 0.12): void {
    this.runSynth('coin', (ctx, out) => {
      const now = ctx.currentTime;
      const pitchMult = 1 + Math.min(stepIndex, 6) * pitchStepUp;
      const f1 = 1180 * pitchMult;
      const f2 = 1780 * pitchMult;

      [f1, f2].forEach((f, idx) => {
        const t = now + idx * 0.025;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.28 : 0.22, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.2);
      });
    });
  }

  playStampThud(): void {
    this.runSynth('move', (ctx, out) => {
      const now = ctx.currentTime;
      this.playFilteredStrike(ctx, out, now, 520, 1.4, 0.075, 0.55);

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.5, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.18);
    });
  }

  playChargeRise(): void {
    this.runSynth('coin', (ctx, out) => {
      const now = ctx.currentTime;
      const arp = [72, 76, 79, 84];
      arp.forEach((m, idx) => {
        const t = now + idx * 0.08;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(m), t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.18, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    });
  }

  playDropClack(index: number): void {
    this.runSynth('move', (ctx, out) => {
      const now = ctx.currentTime;
      this.playFilteredStrike(ctx, out, now, 1650 + (index % 5) * 140, 4.5, 0.025, 0.26);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const f = 430 + (index % 6) * 34;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + 0.045);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.06);
    });
  }
}
