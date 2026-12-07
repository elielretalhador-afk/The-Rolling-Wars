export type SoundEffectId =
  | 'ui_tap'
  | 'ui_nav'
  | 'ui_toggle'
  | 'ui_modal_open'
  | 'ui_modal_close'
  | 'ui_success'
  | 'ui_error'
  | 'notification'
  | 'session_start'
  | 'session_pause'
  | 'session_resume'
  | 'session_finish'
  | 'zone_enter'
  | 'zone_step'
  | 'zone_conquered'
  | 'level_up'
  | 'achievement'
  | 'energy_recharge'
  | 'social_like'
  | 'social_react'
  | 'social_comment'
  | 'chat_send'
  | 'chat_receive';

export interface SoundPlayOptions {
  /** 0..1 optional intensity/progress modifier (used e.g. for zone_step pitch climb or skating speed) */
  intensity?: number;
  /** Optional relative volume multiplier (0..1) */
  gainScale?: number;
}

const SETTINGS_STORAGE_KEY = 'urbanozeiro_player_settings';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private enabled = true;
  private volume = 0.8; // 0..1
  private unlockBound = false;
  private lastPlayedAt = new Map<string, number>();

  constructor() {
    this.syncFromStorage();
  }

  public syncFromStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.audioHaptics) {
          if (typeof parsed.audioHaptics.soundEffectsEnabled === 'boolean') {
            this.enabled = parsed.audioHaptics.soundEffectsEnabled;
          }
          if (typeof parsed.audioHaptics.soundVolume === 'number') {
            this.volume = Math.max(0, Math.min(1, parsed.audioHaptics.soundVolume / 100));
          }
        }
      }
    } catch {
      // ignore storage errors
    }
    this.applyMasterGain();
  }

  public configure(enabled: boolean, volumePercent: number): void {
    this.enabled = Boolean(enabled);
    this.volume = Math.max(0, Math.min(1, (Number(volumePercent) || 0) / 100));
    this.applyMasterGain();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getVolumePercent(): number {
    return Math.round(this.volume * 100);
  }

  public initAutoUnlock(): void {
    if (typeof window === 'undefined' || this.unlockBound) return;
    this.unlockBound = true;

    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (ctx && ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('touchstart', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };

    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.16, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.applyMasterGain();

        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.enabled ? this.volume : 0;
    try {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 1.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private checkCooldown(key: string, minIntervalMs: number): boolean {
    const now = performance.now();
    const last = this.lastPlayedAt.get(key) || 0;
    if (now - last < minIntervalMs) return false;
    this.lastPlayedAt.set(key, now);
    return true;
  }

  private playTone(
    ctx: AudioContext,
    dest: AudioNode,
    params: {
      type?: OscillatorType;
      freqStart: number;
      freqEnd?: number;
      startTime: number;
      duration: number;
      gain?: number;
      attack?: number;
      filterFreq?: number;
    }
  ): void {
    const {
      type = 'sine',
      freqStart,
      freqEnd = freqStart,
      startTime,
      duration,
      gain = 0.25,
      attack = 0.005,
      filterFreq,
    } = params;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, freqEnd),
        startTime + duration
      );
    }

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gain, startTime + Math.min(attack, duration * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, startTime);
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playNoise(
    ctx: AudioContext,
    dest: AudioNode,
    params: {
      startTime: number;
      duration: number;
      gain?: number;
      filterType?: BiquadFilterType;
      freqStart: number;
      freqEnd?: number;
      q?: number;
      attack?: number;
    }
  ): void {
    const {
      startTime,
      duration,
      gain = 0.18,
      filterType = 'bandpass',
      freqStart,
      freqEnd = freqStart,
      q = 1.5,
      attack = 0.01,
    } = params;

    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEnd),
        startTime + duration
      );
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gain, startTime + Math.min(attack, duration * 0.35));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(dest);

    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  public play(id: SoundEffectId, options: SoundPlayOptions = {}): void {
    if (!this.enabled || this.volume <= 0.005) return;

    const cooldowns: Partial<Record<SoundEffectId, number>> = {
      ui_tap: 45,
      ui_nav: 70,
      ui_toggle: 45,
      notification: 300,
    };
    if (!this.checkCooldown(id, cooldowns[id] ?? 60)) return;

    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const t = ctx.currentTime + 0.004;
    const scale = Math.max(0.05, Math.min(1.2, options.gainScale ?? 1));
    const intensity = Math.max(0, Math.min(1, options.intensity ?? 0.5));

    const out = ctx.createGain();
    out.gain.setValueAtTime(scale, t);
    out.connect(this.compressor);

    switch (id) {
      // =====================================================
      // UI & NAVIGATION
      // =====================================================
      case 'ui_tap': {
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: 640,
          freqEnd: 420,
          startTime: t,
          duration: 0.045,
          gain: 0.14,
          attack: 0.002,
        });
        break;
      }

      case 'ui_nav': {
        const base = 440 + intensity * 120;
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: base,
          freqEnd: base * 1.25,
          startTime: t,
          duration: 0.065,
          gain: 0.14,
        });
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: base * 1.5,
          freqEnd: base * 1.5,
          startTime: t + 0.035,
          duration: 0.08,
          gain: 0.11,
        });
        break;
      }

      case 'ui_toggle': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: intensity > 0.5 ? 520 : 680,
          freqEnd: intensity > 0.5 ? 780 : 440,
          startTime: t,
          duration: 0.055,
          gain: 0.14,
        });
        break;
      }

      case 'ui_modal_open': {
        this.playNoise(ctx, out, {
          startTime: t,
          duration: 0.12,
          gain: 0.06,
          filterType: 'bandpass',
          freqStart: 700,
          freqEnd: 2200,
          q: 1.8,
        });
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 360,
          freqEnd: 620,
          startTime: t,
          duration: 0.11,
          gain: 0.12,
        });
        break;
      }

      case 'ui_modal_close': {
        this.playNoise(ctx, out, {
          startTime: t,
          duration: 0.1,
          gain: 0.05,
          filterType: 'bandpass',
          freqStart: 1800,
          freqEnd: 520,
          q: 1.8,
        });
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 500,
          freqEnd: 290,
          startTime: t,
          duration: 0.095,
          gain: 0.1,
        });
        break;
      }

      case 'ui_success': {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          this.playTone(ctx, out, {
            type: 'triangle',
            freqStart: freq,
            startTime: t + idx * 0.055,
            duration: 0.16,
            gain: 0.15,
          });
        });
        break;
      }

      case 'ui_error': {
        this.playTone(ctx, out, {
          type: 'sawtooth',
          freqStart: 195,
          freqEnd: 150,
          startTime: t,
          duration: 0.11,
          gain: 0.14,
          filterFreq: 700,
        });
        this.playTone(ctx, out, {
          type: 'sawtooth',
          freqStart: 165,
          freqEnd: 120,
          startTime: t + 0.11,
          duration: 0.14,
          gain: 0.14,
          filterFreq: 650,
        });
        break;
      }

      case 'notification': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 880,
          startTime: t,
          duration: 0.11,
          gain: 0.15,
        });
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 1318.5,
          startTime: t + 0.08,
          duration: 0.18,
          gain: 0.14,
        });
        break;
      }

      // =====================================================
      // SKATING SESSION & GAMEPLAY
      // =====================================================
      case 'session_start': {
        // Race ignition: sub thump + ascending inline wheel spin-up + neon synth chord
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 130,
          freqEnd: 48,
          startTime: t,
          duration: 0.22,
          gain: 0.28,
        });
        this.playNoise(ctx, out, {
          startTime: t + 0.04,
          duration: 0.28,
          gain: 0.11,
          filterType: 'bandpass',
          freqStart: 500,
          freqEnd: 2800,
          q: 2.2,
        });
        [440, 554.37, 659.25, 880].forEach((freq, idx) => {
          this.playTone(ctx, out, {
            type: 'triangle',
            freqStart: freq,
            startTime: t + 0.05 + idx * 0.06,
            duration: 0.22,
            gain: 0.16,
          });
        });
        break;
      }

      case 'session_pause': {
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: 540,
          freqEnd: 240,
          startTime: t,
          duration: 0.18,
          gain: 0.16,
        });
        this.playNoise(ctx, out, {
          startTime: t,
          duration: 0.16,
          gain: 0.07,
          filterType: 'bandpass',
          freqStart: 1800,
          freqEnd: 450,
        });
        break;
      }

      case 'session_resume': {
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: 320,
          freqEnd: 640,
          startTime: t,
          duration: 0.14,
          gain: 0.17,
        });
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 640,
          freqEnd: 880,
          startTime: t + 0.08,
          duration: 0.16,
          gain: 0.15,
        });
        break;
      }

      case 'session_finish': {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
          this.playTone(ctx, out, {
            type: idx === 4 ? 'sine' : 'triangle',
            freqStart: freq,
            startTime: t + idx * 0.07,
            duration: idx === 4 ? 0.42 : 0.22,
            gain: 0.16,
          });
        });
        break;
      }

      case 'zone_enter': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 587.33,
          startTime: t,
          duration: 0.14,
          gain: 0.18,
        });
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 880,
          startTime: t + 0.1,
          duration: 0.24,
          gain: 0.16,
        });
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: 1174.66,
          startTime: t + 0.18,
          duration: 0.22,
          gain: 0.1,
        });
        break;
      }

      case 'zone_step': {
        const stepFreq = 460 + intensity * 460;
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: stepFreq,
          freqEnd: stepFreq * 1.18,
          startTime: t,
          duration: 0.1,
          gain: 0.16,
        });
        break;
      }

      case 'zone_conquered': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 140,
          freqEnd: 55,
          startTime: t,
          duration: 0.26,
          gain: 0.26,
        });
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((freq, idx) => {
          this.playTone(ctx, out, {
            type: 'triangle',
            freqStart: freq,
            startTime: t + idx * 0.065,
            duration: idx === 5 ? 0.55 : 0.24,
            gain: 0.17,
          });
        });
        break;
      }

      case 'level_up': {
        [392.0, 523.25, 659.25, 783.99, 1046.5, 1567.98].forEach((freq, idx) => {
          this.playTone(ctx, out, {
            type: idx % 2 === 0 ? 'triangle' : 'sine',
            freqStart: freq,
            startTime: t + idx * 0.075,
            duration: idx === 5 ? 0.6 : 0.26,
            gain: 0.18,
          });
        });
        break;
      }

      case 'achievement': {
        [659.25, 830.61, 987.77, 1318.5].forEach((freq, idx) => {
          this.playTone(ctx, out, {
            type: 'sine',
            freqStart: freq,
            startTime: t + idx * 0.07,
            duration: idx === 3 ? 0.5 : 0.24,
            gain: 0.16,
          });
        });
        break;
      }

      case 'energy_recharge': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 280,
          freqEnd: 1120,
          startTime: t,
          duration: 0.34,
          gain: 0.18,
        });
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: 560,
          freqEnd: 1480,
          startTime: t + 0.06,
          duration: 0.3,
          gain: 0.12,
        });
        break;
      }

      // =====================================================
      // SOCIAL & CHAT
      // =====================================================
      case 'social_like': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 420,
          freqEnd: 880,
          startTime: t,
          duration: 0.09,
          gain: 0.17,
        });
        break;
      }

      case 'social_react': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 480,
          freqEnd: 960,
          startTime: t,
          duration: 0.08,
          gain: 0.16,
        });
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: 1046.5,
          freqEnd: 1244.5,
          startTime: t + 0.055,
          duration: 0.09,
          gain: 0.12,
        });
        break;
      }

      case 'social_comment': {
        this.playTone(ctx, out, {
          type: 'triangle',
          freqStart: 520,
          freqEnd: 740,
          startTime: t,
          duration: 0.075,
          gain: 0.14,
        });
        break;
      }

      case 'chat_send': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 540,
          freqEnd: 920,
          startTime: t,
          duration: 0.075,
          gain: 0.15,
        });
        break;
      }

      case 'chat_receive': {
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 740,
          startTime: t,
          duration: 0.07,
          gain: 0.13,
        });
        this.playTone(ctx, out, {
          type: 'sine',
          freqStart: 987.77,
          startTime: t + 0.065,
          duration: 0.1,
          gain: 0.13,
        });
        break;
      }

    }
  }
}

export const SoundService = new SoundEngine();
