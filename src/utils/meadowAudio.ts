import { TimeOfDay } from './atmosphere';

export type FootstepSurface = 'grass' | 'path' | 'wood' | 'snow' | 'ice';

/**
 * Procedural Web Audio ambient meadow soundscape (zero external audio files).
 * Layers: gentle modulated breeze, soft distant birdsong, subtle intermittent
 * cricket chirps, soft walking footsteps (grass vs. dirt path), and distance-
 * attenuated grasshopper hop takeoff + grounded landing impacts.
 */
export class MeadowAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private waterfallGain: GainNode | null = null;
  private waterfallProximity = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = false;
  private volume = 0.45;
  private jumpSfxEnabled = true;
  private timeOfDay: TimeOfDay = 'golden';
  private birdTimer: number | null = null;
  private cricketTimer: number | null = null;
  private lastJumpTime = 0;
  private lastLandTime = 0;
  private lastStepTime = 0;
  private lastIceSlideTime = 0;
  private lastPaddleTime = 0;
  private stepFootIndex = 0;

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

    // 4-second soft pink-tinted noise buffer shared by breeze, waterfall, footsteps, and hop rustles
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
    windLowpass.frequency.value = 420;
    windLowpass.Q.value = 0.55;

    const windLfo = ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.085;
    const windLfoDepth = ctx.createGain();
    windLfoDepth.gain.value = 180;
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windLowpass.frequency);

    const windGain = ctx.createGain();
    windGain.gain.value = 0.44;

    windSource.connect(windLowpass);
    windLowpass.connect(windGain);
    windGain.connect(master);
    windSource.start();
    windLfo.start();

    // 2. Soft Grass Shimmer (gentle airy breeze through tall grass)
    const grassSource = ctx.createBufferSource();
    grassSource.buffer = buffer;
    grassSource.loop = true;
    grassSource.playbackRate.value = 1.12;

    const grassBand = ctx.createBiquadFilter();
    grassBand.type = 'bandpass';
    grassBand.frequency.value = 1280;
    grassBand.Q.value = 0.85;

    const grassLfo = ctx.createOscillator();
    grassLfo.type = 'sine';
    grassLfo.frequency.value = 0.12;
    const grassLfoDepth = ctx.createGain();
    grassLfoDepth.gain.value = 0.025;

    const grassGain = ctx.createGain();
    grassGain.gain.value = 0.05;
    grassLfo.connect(grassLfoDepth);
    grassLfoDepth.connect(grassGain.gain);

    grassSource.connect(grassBand);
    grassBand.connect(grassGain);
    grassGain.connect(master);
    grassSource.start();
    grassLfo.start();

    // 3. Proximity-Modulated Hidden Waterfall & Splash Pool Ambience
    const wfGain = ctx.createGain();
    wfGain.gain.value = this.waterfallProximity * 0.92;
    wfGain.connect(master);
    this.waterfallGain = wfGain;

    const wfRumbleSrc = ctx.createBufferSource();
    wfRumbleSrc.buffer = buffer;
    wfRumbleSrc.loop = true;
    wfRumbleSrc.playbackRate.value = 0.78;
    const wfRumbleLp = ctx.createBiquadFilter();
    wfRumbleLp.type = 'lowpass';
    wfRumbleLp.frequency.value = 280;
    wfRumbleLp.Q.value = 0.5;
    const wfRumbleMix = ctx.createGain();
    wfRumbleMix.gain.value = 0.52;
    wfRumbleSrc.connect(wfRumbleLp);
    wfRumbleLp.connect(wfRumbleMix);
    wfRumbleMix.connect(wfGain);
    wfRumbleSrc.start();

    const wfWashSrc = ctx.createBufferSource();
    wfWashSrc.buffer = buffer;
    wfWashSrc.loop = true;
    wfWashSrc.playbackRate.value = 1.18;
    const wfWashBp = ctx.createBiquadFilter();
    wfWashBp.type = 'bandpass';
    wfWashBp.frequency.value = 920;
    wfWashBp.Q.value = 0.55;
    const wfLfo = ctx.createOscillator();
    wfLfo.type = 'sine';
    wfLfo.frequency.value = 0.22;
    const wfLfoDepth = ctx.createGain();
    wfLfoDepth.gain.value = 160;
    wfLfo.connect(wfLfoDepth);
    wfLfoDepth.connect(wfWashBp.frequency);
    const wfWashMix = ctx.createGain();
    wfWashMix.gain.value = 0.42;
    wfWashSrc.connect(wfWashBp);
    wfWashBp.connect(wfWashMix);
    wfWashMix.connect(wfGain);
    wfWashSrc.start();
    wfLfo.start();

    const wfSpraySrc = ctx.createBufferSource();
    wfSpraySrc.buffer = buffer;
    wfSpraySrc.loop = true;
    wfSpraySrc.playbackRate.value = 1.48;
    const wfSprayHp = ctx.createBiquadFilter();
    wfSprayHp.type = 'bandpass';
    wfSprayHp.frequency.value = 2750;
    wfSprayHp.Q.value = 0.7;
    const wfSprayMix = ctx.createGain();
    wfSprayMix.gain.value = 0.14;
    wfSpraySrc.connect(wfSprayHp);
    wfSprayHp.connect(wfSprayMix);
    wfSprayMix.connect(wfGain);
    wfSpraySrc.start();

    return ctx;
  }

  public setWaterfallProximity(proximity: number) {
    const clamped = Math.max(0, Math.min(1, proximity));
    this.waterfallProximity = clamped;
    if (this.ctx && this.waterfallGain) {
      this.waterfallGain.gain.setTargetAtTime(clamped * 0.92, this.ctx.currentTime, 0.28);
    }
  }

  private scheduleNextCricket() {
    if (this.cricketTimer !== null) {
      window.clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
    }
    if (!this.enabled) return;

    // Relaxing breathing pauses between distant cricket phrases (more active at dusk/golden hour)
    const minDelay =
      this.timeOfDay === 'dusk'
        ? 1800
        : this.timeOfDay === 'golden'
        ? 2900
        : this.timeOfDay === 'afternoon'
        ? 4800
        : 6800;
    const spread =
      this.timeOfDay === 'dusk'
        ? 2600
        : this.timeOfDay === 'golden'
        ? 3600
        : 4800;
    const delay = minDelay + Math.random() * spread;

    this.cricketTimer = window.setTimeout(() => {
      this.playGentleCricketChirp();
      this.scheduleNextCricket();
    }, delay);
  }

  /**
   * Synthesizes a soft, warm, distant cricket phrase (2-3 gentle rhythmic chirps
   * with low-passed mellow pitch and natural pauses so it never sounds shrill or constant).
   */
  private playGentleCricketChirp() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime + 0.02;

    const todGain =
      this.timeOfDay === 'dusk'
        ? 1.0
        : this.timeOfDay === 'golden'
        ? 0.78
        : this.timeOfDay === 'afternoon'
        ? 0.52
        : 0.4;

    // Warm mellow carrier well below shrill 4kHz ear-canal resonance
    const baseFreq = 2500 + Math.random() * 580;
    const chirpCount = 2 + (Math.random() < 0.5 ? 1 : 0);
    const chirpStride = 0.42 + Math.random() * 0.14;
    const distanceScale = 0.55 + Math.random() * 0.45;
    const peakGain = 0.014 * todGain * distanceScale;

    // Warm lowpass softens overtones so chirps feel distant and soothing
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3050;
    lp.Q.value = 0.65;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = (Math.random() - 0.5) * 1.45;
      lp.connect(panner);
      panner.connect(this.masterGain);
    } else {
      lp.connect(this.masterGain);
    }

    for (let c = 0; c < chirpCount; c++) {
      const chirpStart = now + c * chirpStride;
      const pulseCount = 3;
      const pulseStride = 0.044;
      const pulseDur = 0.031;

      // Slight gentle phrase envelope (soft start, mellow fade on last chirp)
      const phraseWeight = c === chirpCount - 1 ? 0.8 : 1.0;

      for (let p = 0; p < pulseCount; p++) {
        const t0 = chirpStart + p * pulseStride;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const f = baseFreq * (1 + (p - 1) * 0.008);
        osc.frequency.setValueAtTime(f, t0);
        osc.frequency.exponentialRampToValueAtTime(f * 0.985, t0 + pulseDur);

        const env = ctx.createGain();
        const amp = peakGain * phraseWeight * (p === 1 ? 1.0 : 0.82);
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(amp, t0 + pulseDur * 0.35);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + pulseDur);

        osc.connect(env);
        env.connect(lp);
        osc.start(t0);
        osc.stop(t0 + pulseDur + 0.015);
      }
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
        ? 4400
        : this.timeOfDay === 'afternoon'
        ? 6000
        : this.timeOfDay === 'golden'
        ? 7600
        : 13500;
    const delay = baseDelay + Math.random() * 6200;

    this.birdTimer = window.setTimeout(() => {
      this.playDistantBirdCall();
      this.scheduleNextBird();
    }, delay);
  }

  private playDistantBirdCall() {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    // Fewer birds at dusk
    if (this.timeOfDay === 'dusk' && Math.random() < 0.6) return;

    const ctx = this.ctx;
    const now = ctx.currentTime + 0.02;
    const notes = 2 + (Math.random() < 0.5 ? 1 : 0);
    const baseFreq = 1850 + Math.random() * 900;
    const pan = (Math.random() - 0.5) * 1.4;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = pan;
      panner.connect(this.masterGain);
    }
    const dest = panner ?? this.masterGain;

    for (let n = 0; n < notes; n++) {
      const start = now + n * (0.15 + Math.random() * 0.08);
      const dur = 0.095 + Math.random() * 0.07;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f0 = baseFreq * (n === 1 ? 1.14 : n === 2 ? 0.94 : 1.0);
      const f1 = f0 * (0.88 + Math.random() * 0.28);
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f1, start + dur);

      const env = ctx.createGain();
      const peak = 0.024 + Math.random() * 0.018;
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + dur * 0.28);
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
      this.scheduleNextCricket();
    } else {
      if (this.birdTimer !== null) {
        window.clearTimeout(this.birdTimer);
        this.birdTimer = null;
      }
      if (this.cricketTimer !== null) {
        window.clearTimeout(this.cricketTimer);
        this.cricketTimer = null;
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
    if (this.enabled) {
      this.scheduleNextCricket();
    }
  }

  /**
   * Soft grounded footstep sound while walking across meadow grass or the dirt footpath.
   */
  public playFootstepSound(isSprint: boolean, surface: FootstepSurface = 'grass') {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastStepTime < 230) return;
    this.lastStepTime = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const isRightFoot = this.stepFootIndex++ % 2 === 1;
    const jitter = 0.9 + Math.random() * 0.2;
    const energy = isSprint ? 1.32 : 1.0;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = isRightFoot ? 0.14 : -0.14;
      panner.connect(this.masterGain);
    }
    const dest = panner ?? this.masterGain;

    // 1. Soft muffled earth heel thump, wooden plank knock, powder snow compression, or crisp ice tap
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = surface === 'wood' || surface === 'ice' ? 'triangle' : 'sine';
    const fStart =
      (surface === 'ice'
        ? 440
        : surface === 'wood'
        ? 168
        : surface === 'snow'
        ? 86
        : surface === 'path'
        ? 128
        : 96) * jitter;
    const fEnd =
      surface === 'ice'
        ? 210
        : surface === 'wood'
        ? 76
        : surface === 'snow'
        ? 42
        : surface === 'path'
        ? 56
        : 44;
    const thumpDur =
      surface === 'ice'
        ? 0.048
        : surface === 'wood'
        ? 0.064
        : surface === 'snow'
        ? 0.095
        : surface === 'path'
        ? 0.068
        : 0.082;
    thumpOsc.frequency.setValueAtTime(fStart, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(fEnd, now + thumpDur);

    const thumpEnv = ctx.createGain();
    const thumpPeak =
      (surface === 'ice'
        ? 0.115
        : surface === 'wood'
        ? 0.135
        : surface === 'snow'
        ? 0.062
        : surface === 'path'
        ? 0.09
        : 0.072) * energy;
    thumpEnv.gain.setValueAtTime(0.0001, now);
    thumpEnv.gain.linearRampToValueAtTime(thumpPeak, now + (surface === 'snow' ? 0.018 : 0.007));
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + thumpDur);

    thumpOsc.connect(thumpEnv);
    thumpEnv.connect(dest);
    thumpOsc.start(now);
    thumpOsc.stop(now + thumpDur + 0.015);

    // Subtle wooden deck board resonance for stairs & pier, or crisp glassy ping on Frozen Lake ice
    if (surface === 'wood' || surface === 'ice') {
      const woodOsc = ctx.createOscillator();
      woodOsc.type = 'sine';
      woodOsc.frequency.setValueAtTime((surface === 'ice' ? 1180 : 365) * jitter, now);
      woodOsc.frequency.exponentialRampToValueAtTime((surface === 'ice' ? 840 : 220) * jitter, now + 0.052);

      const woodEnv = ctx.createGain();
      woodEnv.gain.setValueAtTime(0.0001, now);
      woodEnv.gain.linearRampToValueAtTime((surface === 'ice' ? 0.036 : 0.055) * energy, now + 0.004);
      woodEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

      woodOsc.connect(woodEnv);
      woodEnv.connect(dest);
      woodOsc.start(now);
      woodOsc.stop(now + 0.065);
    }

    // 2. Soft grass brush, packed-dirt scuff, dry wooden sole tap, crisp snow powder crunch, or frosty ice scrape
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    const offset = Math.random() * 2.6;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    if (surface === 'snow') {
      bp.frequency.setValueAtTime(2650 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(1450 * jitter, now + 0.14);
      bp.Q.value = 0.72;
    } else if (surface === 'ice') {
      bp.frequency.setValueAtTime(3400 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(1950 * jitter, now + 0.065);
      bp.Q.value = 1.65;
    } else if (surface === 'wood') {
      bp.frequency.setValueAtTime(1480 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(760 * jitter, now + 0.065);
      bp.Q.value = 1.45;
    } else if (surface === 'path') {
      bp.frequency.setValueAtTime(1900 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(1050 * jitter, now + 0.085);
      bp.Q.value = 1.05;
    } else {
      bp.frequency.setValueAtTime(1180 * jitter, now);
      bp.frequency.exponentialRampToValueAtTime(680 * jitter, now + 0.13);
      bp.Q.value = 0.85;
    }

    const noiseDur =
      surface === 'snow'
        ? 0.165
        : surface === 'ice'
        ? 0.072
        : surface === 'wood'
        ? 0.068
        : surface === 'path'
        ? 0.09
        : 0.145;
    const noiseEnv = ctx.createGain();
    const noisePeak =
      (surface === 'snow'
        ? 0.28
        : surface === 'ice'
        ? 0.18
        : surface === 'wood'
        ? 0.15
        : surface === 'path'
        ? 0.16
        : 0.21) * energy;
    noiseEnv.gain.setValueAtTime(0.0001, now);
    noiseEnv.gain.linearRampToValueAtTime(
      noisePeak,
      now + (surface === 'snow' ? 0.032 : surface === 'grass' ? 0.022 : 0.008)
    );
    noiseEnv.gain.exponentialRampToValueAtTime(0.0001, now + noiseDur);

    noiseSrc.connect(bp);
    bp.connect(noiseEnv);
    noiseEnv.connect(dest);
    noiseSrc.start(now, offset, noiseDur + 0.025);
  }

  /**
   * Soft, crisp crystalline boot-on-ice glide whisper when coasting across the Frozen Lake.
   */
  public playIceSlideSound(intensity: number) {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastIceSlideTime < 550) return;
    this.lastIceSlideTime = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const clamped = Math.max(0.2, Math.min(1, intensity));
    const dur = 0.65 + clamped * 0.65;
    const jitter = 0.94 + Math.random() * 0.12;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * 2.1;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3100 * jitter, now);
    bp.frequency.exponentialRampToValueAtTime(1650 * jitter, now + dur);
    bp.Q.value = 1.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.115 * clamped, now + 0.055);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(this.masterGain);
    src.start(now, offset, dur + 0.04);
  }

  /**
   * Gentle rhythmic canoe paddle dip and silky lake water pull synced to each stroke.
   */
  public playPaddleStrokeSound(isSprint: boolean, side: number) {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastPaddleTime < 460) return;
    this.lastPaddleTime = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;
    const energy = isSprint ? 1.25 : 0.95;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = Math.max(-0.5, Math.min(0.5, side * 0.28));
      panner.connect(this.masterGain);
    }
    const dest = panner ?? this.masterGain;

    // 1. Soft underwater blade entry bloop / plunge
    const dipOsc = ctx.createOscillator();
    dipOsc.type = 'sine';
    dipOsc.frequency.setValueAtTime(165 * jitter, now);
    dipOsc.frequency.exponentialRampToValueAtTime(74 * jitter, now + 0.11);

    const dipEnv = ctx.createGain();
    dipEnv.gain.setValueAtTime(0.0001, now);
    dipEnv.gain.linearRampToValueAtTime(0.095 * energy, now + 0.018);
    dipEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);

    dipOsc.connect(dipEnv);
    dipEnv.connect(dest);
    dipOsc.start(now);
    dipOsc.stop(now + 0.14);

    // 2. Silky sweeping water eddy & gentle blade pull swoosh
    const swirlSrc = ctx.createBufferSource();
    swirlSrc.buffer = this.noiseBuffer;
    const offset = Math.random() * 2.2;

    const swirlBp = ctx.createBiquadFilter();
    swirlBp.type = 'bandpass';
    swirlBp.frequency.setValueAtTime(420 * jitter, now);
    swirlBp.frequency.exponentialRampToValueAtTime(1020 * jitter, now + 0.16);
    swirlBp.frequency.exponentialRampToValueAtTime(340 * jitter, now + 0.44);
    swirlBp.Q.value = 0.9;

    const swirlEnv = ctx.createGain();
    swirlEnv.gain.setValueAtTime(0.0001, now);
    swirlEnv.gain.linearRampToValueAtTime(0.32 * energy, now + 0.085);
    swirlEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

    swirlSrc.connect(swirlBp);
    swirlBp.connect(swirlEnv);
    swirlEnv.connect(dest);
    swirlSrc.start(now, offset, 0.48);

    // 3. Delicate airy drip shimmer as blade lifts out of the water
    const dripStart = now + 0.22;
    const dripSrc = ctx.createBufferSource();
    dripSrc.buffer = this.noiseBuffer;
    const dripBp = ctx.createBiquadFilter();
    dripBp.type = 'bandpass';
    dripBp.frequency.value = 2400 * jitter;
    dripBp.Q.value = 1.4;

    const dripEnv = ctx.createGain();
    dripEnv.gain.setValueAtTime(0.0001, dripStart);
    dripEnv.gain.linearRampToValueAtTime(0.09 * energy, dripStart + 0.04);
    dripEnv.gain.exponentialRampToValueAtTime(0.0001, dripStart + 0.22);

    dripSrc.connect(dripBp);
    dripBp.connect(dripEnv);
    dripEnv.connect(dest);
    dripSrc.start(dripStart, (offset + 1.3) % 2.8, 0.24);
  }

  /**
   * Warm hollow cedar hull rock + gentle shoreline water lap when automatically
   * stepping onto or off the Alpine Lake canoe.
   */
  public playCanoeSplashSound(boarding: boolean) {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Warm wooden hull knock
    const hullOsc = ctx.createOscillator();
    hullOsc.type = 'triangle';
    hullOsc.frequency.setValueAtTime(boarding ? 152 : 178, now);
    hullOsc.frequency.exponentialRampToValueAtTime(boarding ? 68 : 82, now + 0.11);

    const hullEnv = ctx.createGain();
    hullEnv.gain.setValueAtTime(0.0001, now);
    hullEnv.gain.linearRampToValueAtTime(0.16, now + 0.01);
    hullEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    hullOsc.connect(hullEnv);
    hullEnv.connect(this.masterGain);
    hullOsc.start(now);
    hullOsc.stop(now + 0.14);

    // Gentle boat-rocking water lap
    const lapSrc = ctx.createBufferSource();
    lapSrc.buffer = this.noiseBuffer;
    const lapBp = ctx.createBiquadFilter();
    lapBp.type = 'bandpass';
    lapBp.frequency.setValueAtTime(boarding ? 760 : 940, now);
    lapBp.frequency.exponentialRampToValueAtTime(360, now + 0.34);
    lapBp.Q.value = 0.85;

    const lapEnv = ctx.createGain();
    lapEnv.gain.setValueAtTime(0.0001, now);
    lapEnv.gain.linearRampToValueAtTime(0.28, now + 0.045);
    lapEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    lapSrc.connect(lapBp);
    lapBp.connect(lapEnv);
    lapEnv.connect(this.masterGain);
    lapSrc.start(now, Math.random() * 2.4, 0.38);
  }

  /**
   * Subtle springy takeoff rustle / wing flutter when a grasshopper launches.
   */
  public playJumpSound(distanceToPlayer: number, isFlight: boolean) {
    if (!this.enabled || !this.jumpSfxEnabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;
    if (distanceToPlayer > 42) return;

    const nowMs = performance.now();
    if (nowMs - this.lastJumpTime < 340) return;
    this.lastJumpTime = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const proximity = Math.max(0.1, 1 - distanceToPlayer / 42);
    const amp = Math.pow(proximity, 1.55) * (isFlight ? 0.24 : 0.16);

    // Delicate takeoff grass flick / wing flutter
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * 2.5;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isFlight ? 2500 : 2100, now);
    bp.frequency.exponentialRampToValueAtTime(isFlight ? 1350 : 1250, now + (isFlight ? 0.26 : 0.1));
    bp.Q.value = 1.5;

    const env = ctx.createGain();
    const dur = isFlight ? 0.28 : 0.1;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(this.masterGain);
    src.start(now, offset, dur + 0.03);
  }

  /**
   * Distinct, tactile ground touchdown sound when a grasshopper lands after hopping or flying:
   * combines a soft physical body-thup with a crisp grass-slap and quick blade settle.
   */
  public playLandSound(distanceToPlayer: number, isFlight: boolean, hopHeight = 1.6) {
    if (!this.enabled || !this.jumpSfxEnabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running') return;
    if (distanceToPlayer > 46) return;

    const nowMs = performance.now();
    if (nowMs - this.lastLandTime < 140) return;
    this.lastLandTime = nowMs;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const proximity = Math.max(0.12, 1 - distanceToPlayer / 46);
    const falloff = Math.pow(proximity, 1.35);
    const impactWeight = Math.min(1.35, 0.85 + hopHeight * 0.18 + (isFlight ? 0.22 : 0));
    const jitter = 0.92 + Math.random() * 0.16;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = (Math.random() - 0.5) * 0.35;
      panner.connect(this.masterGain);
    }
    const dest = panner ?? this.masterGain;

    // 1. Tactile ground touchdown "thup" (downward-pitching warm body impact)
    const thudOsc = ctx.createOscillator();
    thudOsc.type = 'triangle';
    const thudDur = isFlight ? 0.095 : 0.078;
    thudOsc.frequency.setValueAtTime(225 * jitter, now);
    thudOsc.frequency.exponentialRampToValueAtTime(68 * jitter, now + thudDur);

    const thudLp = ctx.createBiquadFilter();
    thudLp.type = 'lowpass';
    thudLp.frequency.value = 460;

    const thudEnv = ctx.createGain();
    const thudPeak = 0.22 * falloff * impactWeight;
    thudEnv.gain.setValueAtTime(0.0001, now);
    thudEnv.gain.linearRampToValueAtTime(thudPeak, now + 0.006);
    thudEnv.gain.exponentialRampToValueAtTime(0.0001, now + thudDur);

    thudOsc.connect(thudLp);
    thudLp.connect(thudEnv);
    thudEnv.connect(dest);
    thudOsc.start(now);
    thudOsc.stop(now + thudDur + 0.02);

    // 2. Crisp grass-slap & leaf rustle right on touchdown
    const slapSrc = ctx.createBufferSource();
    slapSrc.buffer = this.noiseBuffer;
    const offset1 = Math.random() * 2.4;

    const slapBp = ctx.createBiquadFilter();
    slapBp.type = 'bandpass';
    slapBp.frequency.setValueAtTime(1850 * jitter, now);
    slapBp.frequency.exponentialRampToValueAtTime(720 * jitter, now + 0.14);
    slapBp.Q.value = 1.05;

    const slapDur = isFlight ? 0.18 : 0.14;
    const slapEnv = ctx.createGain();
    const slapPeak = 0.42 * falloff * impactWeight;
    slapEnv.gain.setValueAtTime(0.0001, now);
    slapEnv.gain.linearRampToValueAtTime(slapPeak, now + 0.008);
    slapEnv.gain.exponentialRampToValueAtTime(0.0001, now + slapDur);

    slapSrc.connect(slapBp);
    slapBp.connect(slapEnv);
    slapEnv.connect(dest);
    slapSrc.start(now, offset1, slapDur + 0.03);

    // 3. Subtle brief secondary grass-blade settle flutter
    const settleStart = now + 0.042;
    const settleSrc = ctx.createBufferSource();
    settleSrc.buffer = this.noiseBuffer;
    const offset2 = (offset1 + 1.1) % 2.8;

    const settleBp = ctx.createBiquadFilter();
    settleBp.type = 'bandpass';
    settleBp.frequency.value = 2350 * jitter;
    settleBp.Q.value = 1.3;

    const settleEnv = ctx.createGain();
    const settleDur = 0.075;
    settleEnv.gain.setValueAtTime(0.0001, settleStart);
    settleEnv.gain.linearRampToValueAtTime(0.14 * falloff * impactWeight, settleStart + 0.01);
    settleEnv.gain.exponentialRampToValueAtTime(0.0001, settleStart + settleDur);

    settleSrc.connect(settleBp);
    settleBp.connect(settleEnv);
    settleEnv.connect(dest);
    settleSrc.start(settleStart, offset2, settleDur + 0.02);
  }

  public dispose() {
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.cricketTimer !== null) {
      window.clearTimeout(this.cricketTimer);
      this.cricketTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.waterfallGain = null;
    this.noiseBuffer = null;
  }
}
