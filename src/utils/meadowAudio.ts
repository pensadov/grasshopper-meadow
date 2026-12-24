import { TimeOfDay } from './atmosphere';

/**
 * Procedural Web Audio ambient meadow soundscape (zero external audio files).
 * Layers: gentle modulated breeze, soft distant birdsong, subtle summer insect hum,
 * and optional distance-attenuated grass rustle when a grasshopper hops or takes flight.
 */
export class MeadowAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private insectGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = false;
  private volume = 0.45;
  private jumpSfxEnabled = true;
  private timeOfDay: TimeOfDay = 'afternoon';
  private birdTimer: number | null = null;
  private lastJumpTime = 0;

  private initContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 4-second soft pink-tinted noise buffer shared by breeze and jump rustles
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }
    this.noiseBuffer = buffer;

    // 1. Gentle Meadow Breeze (warm lowpass bed + slow sweeping gust LFO)
    const windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;

    const windLowpass = ctx.createBiquadFilter();
    windLowpass.type = 'lowpass';
    windLowpass.frequency.value = 460;
    windLowpass.Q.value = 0.6;

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.095;
    const windLfoDepth = ctx.createGain();
    windLfoDepth.gain.value = 210;
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windLowpass.frequency);

    const windGain = ctx.createGain();
    windGain.gain.value = 0.52;

    windSource.connect(windLowpass);
    windLowpass.connect(windGain);
    windGain.connect(master);
    windSource.start();
    windLfo.start();

    // 2. Soft Grass Shimmer (high-mid filtered airy breeze layer)
    const grassSource = ctx.createBufferSource();
    grassSource.buffer = buffer;
    grassSource.loop = true;
    grassSource.playbackRate.value = 1.15;

    const grassBand = ctx.createBiquadFilter();
    grassBand.type = 'bandpass';
    grassBand.frequency.value = 1450;
    grassBand.Q.value = 0.9;

    const grassLfo = ctx.createOscillator();
    grassLfo.type = 'sine';
    grassLfo.frequency.value = 0.14;
    const grassLfoDepth = ctx.createGain();
    grassLfoDepth.gain.value = 0.035;

    const grassGain = ctx.createGain();
    grassGain.gain.value = 0.065;
    grassLfo.connect(grassLfoDepth);
    grassLfoDepth.connect(grassGain.gain);

    grassSource.connect(grassBand);
    grassBand.connect(grassGain);
    grassGain.connect(master);
    grassSource.start();
    grassLfo.start();

    // 3. Subtle Distant Summer Insect Hum (gentle rhythmic meadow cricket shimmer)
    const insectOsc1 = ctx.createOscillator();
    insectOsc1.type = 'sine';
    insectOsc1.frequency.value = 4150;
    const insectOsc2 = ctx.createOscillator();
    insectOsc2.type = 'sine';
    insectOsc2.frequency.value = 4166;

    const insectPulseLfo = ctx.createOscillator();
    insectPulseLfo.type = 'sine';
    insectPulseLfo.frequency.value = 2.6;
    const insectPulseDepth = ctx.createGain();
    insectPulseDepth.gain.value = 0.008;

    const insectGain = ctx.createGain();
    insectGain.gain.value = this.getTargetInsectLevel();
    this.insectGain = insectGain;

    insectPulseLfo.connect(insectPulseDepth);
    insectPulseDepth.connect(insectGain.gain);
    insectOsc1.connect(insectGain);
    insectOsc2.connect(insectGain);
    insectGain.connect(master);
    insectOsc1.start();
    insectOsc2.start();
    insectPulseLfo.start();

    return ctx;
  }

  private getTargetInsectLevel(): number {
    switch (this.timeOfDay) {
      case 'dusk':
        return 0.032;
      case 'golden':
        return 0.022;
      case 'afternoon':
        return 0.012;
      case 'morning':
      default:
        return 0.007;
    }
  }

  private scheduleNextBird() {
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (!this.enabled) return;

    const baseDelay =
      this.timeOfDay === 'morning'
        ? 3800
        : this.timeOfDay === 'afternoon'
        ? 5200
        : this.timeOfDay === 'golden'
        ? 6500
        : 12000;
    const delay = baseDelay + Math.random() * 5500;

    this.birdTimer = window.setTimeout(() => {
      this.playDistantBirdCall();
      this.scheduleNextBird();
    }, delay);
  }

  private playDistantBirdCall() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    // Fewer birds at dusk
    if (this.timeOfDay === 'dusk' && Math.random() < 0.55) return;

    const ctx = this.ctx;
    const now = ctx.currentTime + 0.02;
    const notes = 2 + (Math.random() < 0.55 ? 1 : 0);
    const baseFreq = 2100 + Math.random() * 1150;
    const pan = (Math.random() - 0.5) * 1.4;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = pan;
      panner.connect(this.masterGain);
    }
    const dest = panner ?? this.masterGain;

    for (let n = 0; n < notes; n++) {
      const start = now + n * (0.14 + Math.random() * 0.08);
      const dur = 0.09 + Math.random() * 0.07;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f0 = baseFreq * (n === 1 ? 1.16 : n === 2 ? 0.94 : 1.0);
      const f1 = f0 * (0.86 + Math.random() * 0.34);
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f1, start + dur);

      const env = ctx.createGain();
      const peak = 0.032 + Math.random() * 0.025;
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + dur * 0.25);
      env.gain.exponentialRampToValueAtTime(0.0001, start + dur);

      osc.connect(env);
      env.connect(dest);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (enabled) {
      const ctx = this.initContext();
      if (!ctx || !this.masterGain) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(this.volume, now + 0.45);
      this.scheduleNextBird();
    } else {
      if (this.birdTimer !== null) {
        window.clearTimeout(this.birdTimer);
        this.birdTimer = null;
      }
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(0, now + 0.25);
      }
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.enabled && this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume, now, 0.08);
    }
  }

  public setJumpSfxEnabled(enabled: boolean) {
    this.jumpSfxEnabled = enabled;
  }

  public setTimeOfDay(timeOfDay: TimeOfDay) {
    this.timeOfDay = timeOfDay;
    if (this.ctx && this.insectGain) {
      this.insectGain.gain.setTargetAtTime(this.getTargetInsectLevel(), this.ctx.currentTime, 0.5);
    }
  }

  public playJumpSound(distanceToPlayer: number, isFlight: boolean) {
    if (!this.enabled || !this.jumpSfxEnabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;
    if (distanceToPlayer > 42) return;

    const nowMs = performance.now();
    if (nowMs - this.lastJumpTime < 420) return;
    this.lastJumpTime = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const proximity = Math.max(0.08, 1 - distanceToPlayer / 42);
    const amp = proximity * proximity * (isFlight ? 0.26 : 0.18);

    // Delicate grass rustle burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * 2.5;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isFlight ? 2600 : 2100, now);
    bp.frequency.exponentialRampToValueAtTime(isFlight ? 1400 : 1200, now + (isFlight ? 0.28 : 0.11));
    bp.Q.value = 1.6;

    const env = ctx.createGain();
    const dur = isFlight ? 0.3 : 0.11;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(this.masterGain);
    src.start(now, offset, dur + 0.03);
  }

  public dispose() {
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.insectGain = null;
    this.noiseBuffer = null;
  }
}
