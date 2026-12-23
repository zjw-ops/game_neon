/**
 * WebAudio 程序化音效（MILESTONE 07 完善音效）。
 * 不依赖外部音频文件：挥剑（轻重 / 三段音高递进）、命中（连击音高递进）、格挡金属声、
 * 闪避风声、跳跃 / 落地、倒计时 / 开战、胜负结算旋律、UI 音效；带重叠限频与静音持久化。
 */
const MUTE_STORAGE_KEY = 'neon.muted';
const MASTER_VOLUME = 0.34;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private readonly lastPlayed = new Map<string, number>();

  constructor() {
    try {
      if (typeof window !== 'undefined') {
        this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
      }
    } catch {
      this.muted = false;
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** 浏览器要求用户手势后才能播放声音，场景在首次输入时调用 */
  unlock(): void {
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // 忽略隐私模式存储异常
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.01);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) this.uiSelect();
    return this.muted;
  }

  swing(heavy: boolean, stage = 1): void {
    if (!this.allow('swing', 45)) return;
    const pitch = 1 + (Math.min(3, Math.max(1, stage)) - 1) * 0.18;
    if (heavy) {
      this.noiseBurst(0.3, 'bandpass', 420 * pitch, 110, 0.26, 1.1);
      this.tone(180 * pitch, 65, 0.24, 'sawtooth', 0.08);
    } else {
      this.noiseBurst(0.15, 'bandpass', (1050 + stage * 140), 340, 0.16 * pitch, 2.2);
      this.tone(420 * pitch, 240 * pitch, 0.1, 'triangle', 0.05);
    }
  }

  hit(heavy: boolean, combo = 0): void {
    if (!this.allow('hit', 30)) return;
    const rise = Math.pow(1.045, Math.min(12, combo));
    if (heavy) {
      this.tone(170, 48, 0.24, 'sine', 0.36);
      this.tone(120, 50, 0.2, 'sawtooth', 0.14);
      this.noiseBurst(0.16, 'lowpass', 1800, 220, 0.3);
    } else {
      this.tone(230 * rise, 92, 0.14, 'sine', 0.24);
      this.tone(680 * rise, 220, 0.07, 'square', 0.07);
      this.noiseBurst(0.08, 'highpass', 1800, 900, 0.13);
    }
  }

  hurt(): void {
    this.tone(210, 88, 0.17, 'sawtooth', 0.15);
    this.noiseBurst(0.1, 'bandpass', 700, 220, 0.1);
  }

  block(): void {
    if (!this.allow('block', 40)) return;
    // 金属铿锵：高频衰减泛音 + 短噪声脉冲
    this.tone(1480, 1320, 0.18, 'square', 0.09);
    this.tone(2240, 1980, 0.22, 'triangle', 0.11);
    this.tone(3170, 2900, 0.12, 'sine', 0.07);
    this.tone(240, 110, 0.1, 'sine', 0.18);
    this.noiseBurst(0.06, 'highpass', 3200, 2000, 0.12);
  }

  dodge(): void {
    if (!this.allow('dodge', 80)) return;
    this.noiseBurst(0.2, 'highpass', 480, 2100, 0.13);
    this.tone(320, 620, 0.12, 'sine', 0.05);
  }

  jump(): void {
    if (!this.allow('jump', 70)) return;
    this.tone(210, 460, 0.13, 'sine', 0.1);
    this.noiseBurst(0.08, 'highpass', 900, 1800, 0.05);
  }

  land(): void {
    if (!this.allow('land', 80)) return;
    this.tone(120, 48, 0.09, 'sine', 0.16);
    this.noiseBurst(0.06, 'lowpass', 600, 180, 0.09);
  }

  countdown(go: boolean): void {
    if (go) {
      this.tone(523.25, 523.25, 0.35, 'triangle', 0.2);
      this.tone(659.25, 659.25, 0.38, 'sawtooth', 0.08);
      this.tone(783.99, 1046.5, 0.42, 'triangle', 0.14);
      this.noiseBurst(0.25, 'bandpass', 600, 2000, 0.12);
    } else {
      this.tone(440, 440, 0.14, 'square', 0.09);
      this.tone(880, 880, 0.12, 'sine', 0.08);
    }
  }

  ko(): void {
    this.tone(360, 52, 0.72, 'sawtooth', 0.26);
    this.tone(140, 36, 0.65, 'sine', 0.3);
    this.noiseBurst(0.5, 'lowpass', 1400, 120, 0.24);
  }

  victory(): void {
    if (!this.allow('result', 500)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.tone(n, n, 0.26, 'triangle', 0.15), i * 95);
    });
  }

  defeat(): void {
    if (!this.allow('result', 500)) return;
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.tone(n, n * 0.97, 0.3, 'sawtooth', 0.08), i * 120);
    });
  }

  uiMove(): void {
    if (!this.allow('ui', 30)) return;
    this.tone(660, 880, 0.05, 'sine', 0.07);
  }

  uiSelect(): void {
    this.tone(587.33, 880, 0.12, 'triangle', 0.12);
    this.tone(1174.66, 1174.66, 0.1, 'sine', 0.06);
  }

  crystal(kind: 'BLUE' | 'PURPLE' | 'GOLD'): void {
    const base = kind === 'BLUE' ? 880 : kind === 'PURPLE' ? 740 : 990;
    this.tone(base, base * 1.8, 0.18, 'triangle', 0.13);
    this.tone(base * 1.5, base * 2.2, 0.12, 'sine', 0.08);
  }

  success(): void {
    this.tone(440, 880, 0.22, 'triangle', 0.13);
    window.setTimeout(() => this.tone(660, 1320, 0.28, 'sine', 0.1), 90);
  }

  error(): void {
    this.tone(180, 120, 0.18, 'square', 0.09);
  }

  phase(): void {
    this.tone(280, 1120, 0.32, 'sine', 0.13);
    this.noiseBurst(0.22, 'bandpass', 420, 1800, 0.08);
  }

  private allow(key: string, minIntervalMs: number): boolean {
    const now = performance.now();
    const last = this.lastPlayed.get(key) ?? -Infinity;
    if (now - last < minIntervalMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : MASTER_VOLUME;
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.master = master;
    this.noiseBuffer = this.createNoise(ctx);
    return ctx;
  }

  private createNoise(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private noiseBurst(
    duration: number,
    type: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    volume: number,
    q = 1,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || !this.noiseBuffer || this.muted) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}

/** 全局单例：跨场景共享同一个 AudioContext */
export const audio = new AudioManager();
