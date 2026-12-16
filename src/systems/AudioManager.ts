/* eslint-disable @typescript-eslint/no-explicit-any */
declare const wx: any;

type FallbackSfxKey = 'tap' | 'select' | 'move' | 'capture' | 'victory' | 'defeat' | 'coin';

/**
 * Tiny 10ms silent PCM WAV (8kHz 8-bit mono) used to switch iOS WKWebView / WeChat
 * into Playback audio session so WebAudio works reliably even when the mute switch is on.
 */
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAgICAgICAgICAgICAgICA';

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
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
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

function synthSweepWav(
  startFreq: number,
  endFreq: number,
  durationSec: number,
  volume = 0.72,
  harmonicRatio = 0.28
): string {
  const sr = 22050;
  const len = Math.max(1, Math.floor(sr * durationSec));
  const data = new Float32Array(len);
  let phase = 0;
  let phase2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const freq = startFreq * Math.pow(endFreq / startFreq, t);
    phase += (2 * Math.PI * freq) / sr;
    phase2 += (2 * Math.PI * freq * 2.0) / sr;
    const attack = Math.min(1, i / (sr * 0.004));
    const env = attack * Math.pow(1 - t, 1.8);
    data[i] = (Math.sin(phase) + Math.sin(phase2) * harmonicRatio) * env * volume;
  }
  return encodeMonoWavDataUri(data, sr);
}

function synthArpeggioWav(freqs: number[], stepSec: number, noteSec: number, volume = 0.65): string {
  const sr = 22050;
  const totalSec = stepSec * (freqs.length - 1) + noteSec;
  const len = Math.max(1, Math.floor(sr * totalSec));
  const data = new Float32Array(len);
  freqs.forEach((f, idx) => {
    const startIdx = Math.floor(idx * stepSec * sr);
    const noteLen = Math.floor(noteSec * sr);
    for (let i = 0; i < noteLen && startIdx + i < len; i++) {
      const t = i / noteLen;
      const attack = Math.min(1, i / (sr * 0.005));
      const env = attack * Math.pow(1 - t, 1.7);
      const val = (Math.sin((2 * Math.PI * f * i) / sr) + 0.25 * Math.sin((4 * Math.PI * f * i) / sr)) * env * volume;
      data[startIdx + i] += val;
    }
  });
  return encodeMonoWavDataUri(data, sr);
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private outputNode: AudioNode | null = null;
  private silentAudio: HTMLAudioElement | null = null;
  private iosSessionPrimed = false;
  private fallbackUris: Partial<Record<FallbackSfxKey, string>> = {};
  public enabled = true;

  constructor() {
    this.setupWeChatAndMobileUnlock();
  }

  private setupWeChatAndMobileUnlock(): void {
    // WeChat Mini Game: ensure audio ignores the hardware mute switch
    if (typeof wx !== 'undefined' && typeof wx.setInnerAudioOption === 'function') {
      try {
        wx.setInnerAudioOption({ obeyMuteSwitch: false });
      } catch {
        // ignore
      }
    }

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    // iOS 17+ Safari & WKWebView: opt into playback session so sound works even with mute switch on
    this.enablePlaybackAudioSession();

    const onGesture = () => {
      if (!this.enabled) return;
      this.unlock();
    };

    const events = ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click'];
    for (const ev of events) {
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    }

    // WeChat H5 WebView official bridge ready hook
    document.addEventListener('WeixinJSBridgeReady', () => {
      if (this.enabled) this.unlock();
    });

    // Re-resume when returning from background / screen lock (fixes iOS 'interrupted' state)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.enabled && this.ctx && this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
    });
    window.addEventListener('pageshow', () => {
      if (this.enabled && this.ctx && this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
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
      // ignore unsupported browsers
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
          const master = this.ctx.createGain();
          master.gain.value = 1.0;
          if (typeof this.ctx.createDynamicsCompressor === 'function') {
            const comp = this.ctx.createDynamicsCompressor();
            comp.threshold.value = -10;
            comp.knee.value = 12;
            comp.ratio.value = 4;
            comp.attack.value = 0.003;
            comp.release.value = 0.12;
            master.connect(comp);
            comp.connect(this.ctx.destination);
          } else {
            master.connect(this.ctx.destination);
          }
          this.outputNode = master;
        } catch {
          this.outputNode = this.ctx.destination;
        }
      }
    }
    return this.ctx;
  }

  /**
   * Synchronously unlock WebAudio + iOS/WeChat HTMLAudio session inside any user tap/touch.
   */
  unlock(): void {
    if (!this.enabled) return;
    this.enablePlaybackAudioSession();

    const ctx = this.createOrGetContext();
    if (ctx) {
      if (ctx.state !== 'running') {
        ctx.resume().catch(() => {});
      }
      // 1-sample silent buffer trigger unlocks WebKit/iOS audio graph immediately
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

    // Prime HTML5 <audio> once on iOS/WeChat to route WebAudio through the Playback channel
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

  private getOutput(ctx: AudioContext): AudioNode {
    return this.outputNode ?? ctx.destination;
  }

  private getFallbackUri(key: FallbackSfxKey): string | null {
    if (typeof btoa === 'undefined') return null;
    if (!this.fallbackUris[key]) {
      switch (key) {
        case 'tap':
          this.fallbackUris[key] = synthSweepWav(680, 980, 0.065, 0.65);
          break;
        case 'select':
          this.fallbackUris[key] = synthSweepWav(480, 780, 0.085, 0.72);
          break;
        case 'move':
          this.fallbackUris[key] = synthSweepWav(640, 240, 0.095, 0.85, 0.35);
          break;
        case 'capture':
          this.fallbackUris[key] = synthSweepWav(580, 920, 0.22, 0.85, 0.3);
          break;
        case 'coin':
          this.fallbackUris[key] = synthSweepWav(860, 1280, 0.14, 0.75, 0.22);
          break;
        case 'victory':
          this.fallbackUris[key] = synthArpeggioWav([523.25, 659.25, 783.99, 1046.5], 0.085, 0.26, 0.55);
          break;
        case 'defeat':
          this.fallbackUris[key] = synthArpeggioWav([440, 392, 329.63], 0.11, 0.24, 0.55);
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

  /**
   * Execute WebAudio synth if context is running; if suspended/interrupted (iOS/WeChat),
   * resume first and schedule cleanly, falling back to HTML5 <audio> WAV if WebAudio is blocked.
   */
  private runSynth(fallbackKey: FallbackSfxKey, synthFn: (ctx: AudioContext, out: AudioNode) => void): void {
    if (!this.enabled) return;
    const ctx = this.createOrGetContext();
    if (!ctx) {
      this.playHtmlFallback(fallbackKey);
      return;
    }

    const out = this.getOutput(ctx);
    if (ctx.state === 'running') {
      try {
        synthFn(ctx, out);
      } catch {
        this.playHtmlFallback(fallbackKey);
      }
      return;
    }

    // Attempt resume and schedule right once active
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (ctx.state === 'running') {
            try {
              synthFn(ctx, out);
            } catch {
              this.playHtmlFallback(fallbackKey);
            }
          } else {
            this.playHtmlFallback(fallbackKey);
          }
        }).catch(() => {
          this.playHtmlFallback(fallbackKey);
        });
      } else {
        this.playHtmlFallback(fallbackKey);
      }
    } catch {
      this.playHtmlFallback(fallbackKey);
    }
  }

  playTap(): void {
    this.runSynth('tap', (ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.08);
    });
  }

  playSelect(): void {
    this.runSynth('select', (ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.07);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.38, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.095);
    });
  }

  /**
   * Tactile hollow hardwood piece-into-socket "哒!" clack tuned for phone speakers.
   */
  playMove(): void {
    this.runSynth('move', (ctx, out) => {
      const now = ctx.currentTime;

      // Warm wooden cavity body knock
      const body = ctx.createOscillator();
      const bGain = ctx.createGain();
      body.type = 'triangle';
      body.frequency.setValueAtTime(520, now);
      body.frequency.exponentialRampToValueAtTime(210, now + 0.08);
      bGain.gain.setValueAtTime(0.001, now);
      bGain.gain.linearRampToValueAtTime(0.48, now + 0.004);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      body.connect(bGain);
      bGain.connect(out);
      body.start(now);
      body.stop(now + 0.105);

      // Crisp upper wood-click attack transient (clearly audible on small phone speakers!)
      const click = ctx.createOscillator();
      const cGain = ctx.createGain();
      click.type = 'sine';
      click.frequency.setValueAtTime(1280, now);
      click.frequency.exponentialRampToValueAtTime(580, now + 0.035);
      cGain.gain.setValueAtTime(0.001, now);
      cGain.gain.linearRampToValueAtTime(0.28, now + 0.002);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      click.connect(cGain);
      cGain.connect(out);
      click.start(now);
      click.stop(now + 0.05);
    });
  }

  /**
   * Escalating pentatonic combo-jump audio feedback.
   */
  playCapture(comboCount: number, style: 'splash' | 'pop' | 'jade' | 'chime'): void {
    this.runSynth('capture', (ctx, out) => {
      const now = ctx.currentTime;
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
      const baseFreq = pentatonic[Math.min(Math.max(comboCount - 1, 0), pentatonic.length - 1)];

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = style === 'jade' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(baseFreq * 0.85, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.15, now + 0.085);
      osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.24);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.46, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.29);

      if (comboCount >= 2) {
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(baseFreq * 1.5, now + 0.035);
        gain2.gain.setValueAtTime(0.001, now + 0.035);
        gain2.gain.linearRampToValueAtTime(0.32, now + 0.045);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc2.connect(gain2);
        gain2.connect(out);
        osc2.start(now + 0.035);
        osc2.stop(now + 0.35);
      }

      const thump = ctx.createOscillator();
      const tGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(340, now);
      thump.frequency.exponentialRampToValueAtTime(110, now + 0.085);
      tGain.gain.setValueAtTime(0.001, now);
      tGain.gain.linearRampToValueAtTime(0.36, now + 0.004);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      thump.connect(tGain);
      tGain.connect(out);
      thump.start(now);
      thump.stop(now + 0.11);
    });
  }

  playVictory(): void {
    this.runSynth('victory', (ctx, out) => {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.36, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    });
  }

  playDefeat(): void {
    this.runSynth('defeat', (ctx, out) => {
      const now = ctx.currentTime;
      const notes = [440.0, 392.0, 329.63];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.11;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.32, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    });
  }

  playUnlock(): void {
    this.runSynth('victory', (ctx, out) => {
      const now = ctx.currentTime;
      const notes = [587.33, 739.99, 880, 1174.66];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.068;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.34, t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.28);
      });
    });
  }

  playCoinPop(stepIndex: number, pitchStepUp = 0.15): void {
    this.runSynth('coin', (ctx, out) => {
      const now = ctx.currentTime;
      const pitchMult = 1 + stepIndex * pitchStepUp;
      const base = 760 * pitchMult;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.075);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.38, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.18);
    });
  }

  playStampThud(): void {
    this.runSynth('move', (ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.52, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.18);
    });
  }

  playChargeRise(): void {
    this.runSynth('coin', (ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(960, now + 0.42);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.26, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.5);
    });
  }

  playDropClack(index: number): void {
    this.runSynth('move', (ctx, out) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const f = 460 + (index % 6) * 42;
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.55, now + 0.05);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.07);
    });
  }
}
