/**
 * Dynamic spatial & surface-aware procedural Web Audio soundscape.
 * - Single cached 2.0s pink/white noise AudioBuffer shared by wind, water, wings, footsteps & foley
 * - Persistent zero-allocation environmental bus modulated via setTargetAtTime (~15 Hz)
 * - Surface-aware footsteps (marble / grass / water) & feathered wing-beat whooshes
 * - Biome & time-of-day adaptive harmonic BGM arpeggios
 * Zero external asset dependencies.
 */
export type SurfaceMaterial = 'marble' | 'grass' | 'water';

export interface EnvironmentAudioParams {
  speed: number;
  altitude: number;
  isFlying: boolean;
  nearestWaterDist: number;
  biome: string;
  skyMood: string;
  inCombat: boolean;
}

class CelestialAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private ambientStarted = false;

  private muted = false;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmStep = 0;
  private currentBiome = 'citadel';
  private currentMood = 'noon';
  private inCombat = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      // Warm pink-tinted noise for natural wind, water & feather rush
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  private ensureAmbientBus(ctx: AudioContext): void {
    if (this.ambientStarted || !this.noiseBuffer || ctx.state !== 'running') return;
    this.ambientStarted = true;

    // Continuous Wind Rush Bus
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 260;
    windFilter.Q.value = 1.1;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0001;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // Continuous Distance-Attenuated Waterfall & Sacred Spring Bus
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = this.noiseBuffer;
    waterSrc.loop = true;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 950;
    const waterGain = ctx.createGain();
    waterGain.gain.value = 0.0001;
    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(ctx.destination);
    waterSrc.start();
    this.waterFilter = waterFilter;
    this.waterGain = waterGain;
  }

  private playFilteredNoiseBurst(
    freq: number,
    q: number,
    peakGain: number,
    durationSec: number,
    type: BiquadFilterType = 'bandpass',
    freqEnd?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + Math.min(0.025, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    const offset = Math.random() * 1.2;
    src.start(now, offset, durationSec + 0.05);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopBgm();
      if (this.windGain && this.ctx) {
        this.windGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      if (this.waterGain && this.ctx) {
        this.waterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
    } else {
      this.startBgm();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * Zero-allocation spatial ambient updater (called ~15Hz from canvas loop).
   */
  updateEnvironmentAudio(params: EnvironmentAudioParams): void {
    this.currentBiome = params.biome;
    this.currentMood = params.skyMood;
    this.inCombat = params.inCombat;

    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    this.ensureAmbientBus(this.ctx);
    const now = this.ctx.currentTime;

    if (this.windFilter && this.windGain) {
      const speedNorm = Math.min(1, params.speed / 24);
      const altNorm = Math.min(1, Math.max(0, (params.altitude + 4) / 48));
      const targetFreq = 220 + speedNorm * 580 + altNorm * 220;
      const targetVol = params.isFlying
        ? 0.014 + speedNorm * 0.036 + altNorm * 0.01
        : 0.004 + speedNorm * 0.016 + altNorm * 0.006;
      this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.09);
      this.windGain.gain.setTargetAtTime(targetVol, now, 0.09);
    }

    if (this.waterGain && this.waterFilter) {
      const proximity = Math.max(0, 1 - params.nearestWaterDist / 40);
      const targetWaterVol = proximity * proximity * 0.044;
      this.waterGain.gain.setTargetAtTime(Math.max(0.0001, targetWaterVol), now, 0.1);
      this.waterFilter.frequency.setTargetAtTime(520 + proximity * 1150, now, 0.1);
    }
  }

  startBgm(): void {
    if (this.muted || typeof window === 'undefined' || this.bgmTimer) return;
    const lydianNotes = [
      523.25, 659.25, 783.99, 987.77, 880.0, 659.25, 587.33, 783.99,
      523.25, 659.25, 1046.5, 987.77, 783.99, 659.25, 587.33, 523.25,
    ];
    const rainbowNotes = [
      659.25, 783.99, 987.77, 1174.66, 1318.5, 987.77, 880.0, 1174.66,
      659.25, 783.99, 1318.5, 1174.66, 987.77, 880.0, 783.99, 659.25,
    ];
    const abyssalNotes = [
      293.66, 311.13, 440.0, 466.16, 440.0, 349.23, 311.13, 293.66,
      293.66, 349.23, 440.0, 523.25, 466.16, 440.0, 349.23, 293.66,
    ];

    this.bgmTimer = setInterval(() => {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      this.ensureAmbientBus(ctx);
      const now = ctx.currentTime;

      const scale =
        this.currentBiome === 'abyssal'
          ? abyssalNotes
          : this.currentBiome === 'rainbow'
            ? rainbowNotes
            : lydianNotes;
      const freq = scale[this.bgmStep % scale.length];
      this.bgmStep += 1;

      const isNight = this.currentMood === 'starlight';
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isNight ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isNight ? freq * 0.5 : freq, now);

      const peak = this.inCombat ? 0.025 : isNight ? 0.017 : 0.021;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.4);

      if (this.bgmStep % 4 === 1 || (this.inCombat && this.bgmStep % 2 === 1)) {
        const pad = ctx.createOscillator();
        const padGain = ctx.createGain();
        pad.type = this.inCombat ? 'sawtooth' : 'triangle';
        const padFilter = ctx.createBiquadFilter();
        padFilter.type = 'lowpass';
        padFilter.frequency.value = this.inCombat ? 360 : 520;
        pad.frequency.setValueAtTime(freq * 0.25, now);
        padGain.gain.setValueAtTime(0.0001, now);
        padGain.gain.exponentialRampToValueAtTime(this.inCombat ? 0.012 : 0.014, now + 0.18);
        padGain.gain.exponentialRampToValueAtTime(0.0001, now + (this.inCombat ? 0.65 : 2.3));
        pad.connect(padFilter);
        padFilter.connect(padGain);
        padGain.connect(ctx.destination);
        pad.start(now);
        pad.stop(now + (this.inCombat ? 0.7 : 2.35));
      }
    }, 680);
  }

  stopBgm(): void {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  playFootstep(surface: SurfaceMaterial, isRunning: boolean): void {
    const vol = isRunning ? 1.0 : 0.62;
    if (surface === 'marble') {
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const pitch = 680 + Math.random() * 140;
      osc.frequency.setValueAtTime(pitch, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
      gain.gain.setValueAtTime(0.025 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
      this.playFilteredNoiseBurst(1900, 2.2, 0.014 * vol, 0.04, 'bandpass');
    } else if (surface === 'water') {
      this.playFilteredNoiseBurst(1350, 1.4, 0.036 * vol, 0.14, 'bandpass', 620);
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520 + Math.random() * 180, now);
      osc.frequency.exponentialRampToValueAtTime(1250, now + 0.08);
      gain.gain.setValueAtTime(0.018 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } else {
      // Grass rustle
      this.playFilteredNoiseBurst(1650 + Math.random() * 350, 1.3, 0.026 * vol, 0.075, 'bandpass');
    }
  }

  playWingFlap(intensity = 1.0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.048 * intensity, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    // Feathered air-whoosh layer
    this.playFilteredNoiseBurst(480, 0.9, 0.046 * intensity, 0.22, 'bandpass', 240);
  }

  playLanding(surface: SurfaceMaterial, impactSpeed = 10): void {
    const k = Math.min(1.2, Math.max(0.5, impactSpeed / 14));
    this.playFootstep(surface, true);
    this.playFilteredNoiseBurst(surface === 'water' ? 980 : 280, 1.2, 0.04 * k, 0.16, 'lowpass');
  }

  playSlide(surface: SurfaceMaterial): void {
    const freq = surface === 'water' ? 1450 : surface === 'grass' ? 1850 : 950;
    this.playFilteredNoiseBurst(freq, 1.1, 0.032, 0.32, 'bandpass', freq * 0.55);
  }

  playClimbStep(): void {
    this.playFilteredNoiseBurst(620 + Math.random() * 160, 2.0, 0.02, 0.06, 'bandpass');
  }

  playBrazierIgnite(): void {
    this.playFilteredNoiseBurst(420, 0.8, 0.05, 0.35, 'bandpass', 1200);
  }

  playUpdraftWhoosh(): void {
    this.playFilteredNoiseBurst(260, 1.1, 0.055, 0.58, 'bandpass', 980);
  }

  playSteamQuench(): void {
    this.playFilteredNoiseBurst(2400, 0.7, 0.048, 0.55, 'highpass', 950);
  }

  playTreeRustle(): void {
    this.playFilteredNoiseBurst(2100, 1.2, 0.035, 0.28, 'bandpass', 1400);
  }

  playCast(category: string): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const baseFreq: Record<string, number> = {
      radiant: 587.33,
      wings: 440,
      aegis: 523.25,
      elemental: 392,
      divine: 659.25,
      seraphic: 783.99,
    };

    const freq = baseFreq[category] ?? 523.25;
    osc.type = category === 'elemental' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.48, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playSkyRing(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [659.25, 880, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.085, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playShrine(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  playTeleport(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(1280, now + 0.35);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  playAwakening(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((n, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const start = now + idx * 0.085;
      osc.frequency.setValueAtTime(n, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.09, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.48);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.5);
    });
  }

  playHit(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.11);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }
}

export const celestialAudio = new CelestialAudio();
