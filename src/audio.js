/* ------------------------------------------------------------------ *
 *  AURELIA — procedural island ambience.
 *  No audio files: brown-noise surf, stereo swash, synthesized gulls
 *  and a few night crickets, all built with the Web Audio API.
 * ------------------------------------------------------------------ */

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function makeNoiseBuffer(ctx, seconds, kind) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let brown = 0;
    let pink0 = 0;
    let pink1 = 0;
    let pink2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') {
        brown = (brown + 0.02 * white) / 1.02;
        data[i] = brown * 3.4;
      } else if (kind === 'pink') {
        pink0 = 0.99765 * pink0 + white * 0.099046;
        pink1 = 0.963 * pink1 + white * 0.2965164;
        pink2 = 0.57 * pink2 + white * 1.0526913;
        data[i] = (pink0 + pink1 + pink2 + white * 0.1848) * 0.12;
      } else {
        data[i] = white * 0.6;
      }
    }
    // soften the loop seam with short crossfades
    const fade = Math.floor(ctx.sampleRate * 0.08);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * t + data[length - fade + i] * (1 - t);
    }
  }
  return buffer;
}

function createPanner(ctx, value) {
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = value;
    return p;
  }
  const p = ctx.createPanner();
  p.panningModel = 'equalpower';
  p.setPosition(value, 0, 0.4);
  return p;
}

export class IslandAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.started = false;
    this.oceanVolume = 0.78;
    this.gullVolume = 0.6;
    this.cricketVolume = 0.35;
    this.master = null;
    this.oceanBus = null;
    this.gullBus = null;
    this.cricketBus = null;
    this.sources = [];
    this.surfGain = null;
    this.surfFilter = null;
    this.washGains = [];
    this.washFilters = [];
    this.gullTimer = null;
    this.cricketTimer = null;
    this._lastEnv = { day: -1, night: -1 };
    this._envTime = 0;
    this.onStateChange = null;
    this._activity = 0;
  }

  async enable() {
    if (!this.ctx) this._build();
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.enabled = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.85, now, 0.6);
    this.started = true;
    this._scheduleGull(1.2);
    this._scheduleCricket(2.0);
    this.onStateChange?.(true);
    return true;
  }

  disable() {
    if (!this.ctx) {
      this.onStateChange?.(false);
      return;
    }
    this.enabled = false;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.0001, now, 0.25);
    if (this.gullTimer) clearTimeout(this.gullTimer);
    if (this.cricketTimer) clearTimeout(this.cricketTimer);
    this.gullTimer = null;
    this.cricketTimer = null;
    this.onStateChange?.(false);
  }

  async toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable();
  }

  setOceanVolume(v) {
    this.oceanVolume = clamp01(v);
    if (!this.ctx) return;
    this._applyMix();
  }

  setGullVolume(v) {
    this.gullVolume = clamp01(v);
    if (!this.ctx) return;
    this._applyMix();
  }

  setCricketVolume(v) {
    this.cricketVolume = clamp01(v);
    if (!this.ctx) return;
    this._applyMix();
  }

  updateEnvironment(dayFactor, nightFactor, dt) {
    this._envTime += dt;
    if (this._envTime < 0.2) return;
    this._envTime = 0;
    if (!this.ctx) return;
    if (Math.abs(dayFactor - this._lastEnv.day) < 0.015 && Math.abs(nightFactor - this._lastEnv.night) < 0.015) return;
    this._lastEnv.day = dayFactor;
    this._lastEnv.night = nightFactor;
    this._applyMix(dayFactor, nightFactor);
  }

  _applyMix(dayFactor = this._lastEnv.day < 0 ? 0.5 : this._lastEnv.day, nightFactor = this._lastEnv.night < 0 ? 0 : this._lastEnv.night) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const gullDay = 0.1 + 0.9 * clamp01(dayFactor);
    const gullLevel = this.gullVolume * gullDay * (1 - clamp01(nightFactor) * 0.92);
    this.oceanBus.gain.setTargetAtTime(this.oceanVolume, now, 0.2);
    this.gullBus.gain.setTargetAtTime(0.22 * gullLevel, now, 0.8);
    this.cricketBus.gain.setTargetAtTime(0.17 * this.cricketVolume * clamp01(nightFactor), now, 1.2);
  }

  _build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(ctx.destination);

    this.oceanBus = ctx.createGain();
    this.oceanBus.gain.value = this.oceanVolume;
    this.oceanBus.connect(this.master);

    this.gullBus = ctx.createGain();
    this.gullBus.gain.value = 0.12;
    this.gullBus.connect(this.master);

    this.cricketBus = ctx.createGain();
    this.cricketBus.gain.value = 0;
    this.cricketBus.connect(this.master);

    const brown = makeNoiseBuffer(ctx, 6, 'brown');
    const whiteA = makeNoiseBuffer(ctx, 4.3, 'white');
    const whiteB = makeNoiseBuffer(ctx, 4.7, 'pink');

    const startLoop = (buffer) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.start(0, Math.random() * buffer.duration);
      this.sources.push(src);
      return src;
    };

    // deep, slow surf rumble
    const surfSrc = startLoop(brown);
    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 380;
    surfFilter.Q.value = 0.55;
    const surfGain = ctx.createGain();
    surfGain.gain.value = 0.1;
    surfSrc.connect(surfFilter).connect(surfGain).connect(this.oceanBus);
    this.surfGain = surfGain;
    this.surfFilter = surfFilter;

    // two decorrelated foam washes for width
    const washSpecs = [
      { buffer: whiteA, pan: -0.52, offset: 0, hp: 380, bp: 1150, q: 0.6 },
      { buffer: whiteB, pan: 0.55, offset: 1.9, hp: 300, bp: 980, q: 0.7 },
    ];
    for (const spec of washSpecs) {
      const src = startLoop(spec.buffer);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = spec.hp;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = spec.bp;
      bp.Q.value = spec.q;
      const gain = ctx.createGain();
      gain.gain.value = 0.04;
      const pan = createPanner(ctx, spec.pan);
      src.connect(hp).connect(bp).connect(gain).connect(pan).connect(this.oceanBus);
      this.washGains.push(gain);
      this.washFilters.push({ hp, bp, offset: spec.offset });
    }

    // airy wind high above the surf
    const windSrc = startLoop(makeNoiseBuffer(ctx, 5.2, 'pink'));
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 460;
    windFilter.Q.value = 0.38;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.018;
    const windPan = createPanner(ctx, -0.15);
    windSrc.connect(windFilter).connect(windGain).connect(windPan).connect(this.master);

    this._buildGullVoice();
    this._applyMix(0.6, 0);
    this._animateSurf();
  }

  _animateSurf() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.surfGain) {
      const swell = 0.5 + 0.5 * Math.sin(t * 0.52 + Math.sin(t * 0.17) * 1.1);
      const crash = Math.pow(0.5 + 0.5 * Math.sin(t * 0.81 + 1.7 + Math.sin(t * 0.23) * 1.2), 3.2);
      const env = 0.2 + swell * 0.5 + crash * 0.38;
      this.surfGain.gain.setTargetAtTime(0.045 + env * 0.1, t, 0.25);
      this.surfFilter.frequency.setTargetAtTime(260 + env * 380, t, 0.4);
      for (let i = 0; i < this.washGains.length; i++) {
        const spec = this.washFilters[i];
        const tt = t + spec.offset;
        const crash2 = Math.pow(0.5 + 0.5 * Math.sin(tt * 0.81 + 1.7 + Math.sin(tt * 0.23) * 1.2), 3.4);
        const swell2 = 0.5 + 0.5 * Math.sin(tt * 0.52 + Math.sin(tt * 0.17) * 1.1);
        this.washGains[i].gain.setTargetAtTime(0.012 + crash2 * 0.055 + swell2 * 0.012, t, 0.2);
        spec.bp.frequency.setTargetAtTime(700 + crash2 * 900 + swell2 * 250, t, 0.35);
      }
    }
    setTimeout(() => this._animateSurf(), 220);
  }

  _buildGullVoice() {
    // A gull is a small sawtooth-ish glottal source, band-limited,
    // with a fast pitch contour and a soft saturation stage.
    const ctx = this.ctx;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 2.1) * 0.8;
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    shaper.connect(this.gullBus);
    this._gullShaper = shaper;
  }

  _scheduleGull(delay) {
    if (!this.enabled) return;
    if (this.gullTimer) clearTimeout(this.gullTimer);
    const wait = (delay ?? (3.5 + Math.random() * 5.5)) * 1000;
    this.gullTimer = setTimeout(() => {
      if (!this.enabled) return;
      if (this._lastEnv.day > 0.08) this._gullCall();
      this._scheduleGull();
    }, wait);
  }

  _gullCall() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const basePitch = 0.85 + Math.random() * 0.42;
    const panValue = (Math.random() * 2 - 1) * 0.75;
    const pan = createPanner(ctx, panValue);
    const voice = ctx.createGain();
    voice.gain.value = 0.0;
    voice.connect(pan).connect(this._gullShaper);
    const calls = 1 + Math.floor(Math.random() * 3);
    let t = now + 0.02;
    for (let i = 0; i < calls; i++) {
      const isLong = Math.random() < 0.4;
      const dur = isLong ? 0.32 + Math.random() * 0.12 : 0.16 + Math.random() * 0.09;
      const f0 = (isLong ? 760 : 1500) * basePitch * (0.92 + Math.random() * 0.16);
      const fPeak = f0 * (isLong ? 1.32 : 1.42);
      const fEnd = f0 * (isLong ? 0.72 : 0.82);
      const osc = ctx.createOscillator();
      osc.type = isLong ? 'triangle' : 'sawtooth';
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.value = 0.5;
      const vib = ctx.createOscillator();
      vib.frequency.value = 33 + Math.random() * 18;
      const vibGain = ctx.createGain();
      vibGain.gain.value = f0 * 0.02;
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);

      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(fPeak, t + dur * 0.22);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
      osc2.frequency.setValueAtTime(f0 * 0.5, t);
      osc2.frequency.exponentialRampToValueAtTime(fEnd * 0.48, t + dur);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f0 * 1.35;
      bp.Q.value = 1.8;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 420;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(isLong ? 0.15 : 0.2, t + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(bp);
      osc2.connect(bp);
      bp.connect(hp).connect(env).connect(voice);
      osc.start(t);
      osc2.start(t);
      vib.start(t);
      osc.stop(t + dur + 0.03);
      osc2.stop(t + dur + 0.03);
      vib.stop(t + dur + 0.03);
      t += dur + 0.06 + Math.random() * 0.14;
    }
    // one shared voice envelope keeps the phrase together
    voice.gain.setValueAtTime(0.0001, now);
    voice.gain.exponentialRampToValueAtTime(0.55, now + 0.03);
    voice.gain.setValueAtTime(0.55, t);
    voice.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  }

  _scheduleCricket(delay) {
    if (!this.enabled) return;
    if (this.cricketTimer) clearTimeout(this.cricketTimer);
    const wait = (delay ?? (0.35 + Math.random() * 1.5)) * 1000;
    this.cricketTimer = setTimeout(() => {
      if (!this.enabled) return;
      if (this._lastEnv.night > 0.35) this._cricketChirp();
      this._scheduleCricket();
    }, wait);
  }

  _cricketChirp() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pan = createPanner(ctx, (Math.random() * 2 - 1) * 0.8);
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 3900 + Math.random() * 1100;
    const amp = ctx.createGain();
    amp.gain.value = 0.035;
    osc.connect(amp).connect(gain).connect(pan).connect(this.cricketBus);
    const pulses = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < pulses; i++) {
      const t = now + i * 0.055;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.09, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    }
    osc.start(now);
    osc.stop(now + pulses * 0.06 + 0.03);
  }
}
