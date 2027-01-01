// Procedural WebAudio foley synthesizer for Alderglen Rink.
// Generates ice-glide granite rumble, rhythmic broom-bristle swish, modal granite-on-granite clack,
// release thud, and warm brass end-chimes with zero external audio assets.

export class CurlingAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.noiseBuffer = null;

    // Continuous slide & sweep channels
    this.glideGain = null;
    this.glideFilter = null;
    this.sweepGain = null;
    this.sweepFilter = null;
    this.sweepPhase = 0;
  }

  unlock() {
    if (this.muted) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
      this.setupContinuousChannels();
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  createNoiseBuffer(ctx, durationSec) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm pink-tinted noise for authentic pebble ice texture
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    return buffer;
  }

  setupContinuousChannels() {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;

    // 1. Granite-on-pebble ice glide rumble
    const glideSrc = ctx.createBufferSource();
    glideSrc.buffer = this.noiseBuffer;
    glideSrc.loop = true;

    this.glideFilter = ctx.createBiquadFilter();
    this.glideFilter.type = 'bandpass';
    this.glideFilter.frequency.value = 185;
    this.glideFilter.Q.value = 1.6;

    this.glideGain = ctx.createGain();
    this.glideGain.gain.value = 0;

    glideSrc.connect(this.glideFilter);
    this.glideFilter.connect(this.glideGain);
    this.glideGain.connect(ctx.destination);
    glideSrc.start();

    // 2. Crisp rhythmic broom-on-ice sweep swish
    const sweepSrc = ctx.createBufferSource();
    sweepSrc.buffer = this.noiseBuffer;
    sweepSrc.loop = true;

    this.sweepFilter = ctx.createBiquadFilter();
    this.sweepFilter.type = 'bandpass';
    this.sweepFilter.frequency.value = 2200;
    this.sweepFilter.Q.value = 2.4;

    this.sweepGain = ctx.createGain();
    this.sweepGain.gain.value = 0;

    sweepSrc.connect(this.sweepFilter);
    this.sweepFilter.connect(this.sweepGain);
    this.sweepGain.connect(ctx.destination);
    sweepSrc.start();
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted && this.glideGain && this.sweepGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.glideGain.gain.setTargetAtTime(0, now, 0.03);
      this.sweepGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Modulate continuous ice-glide and broom-sweep synthesis every frame. */
  updateMotion(maxSpeed, sweepIntensity, dt) {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const glideLevel = maxSpeed > 0.05 ? Math.min(0.18, 0.02 + (maxSpeed / 8.5) * 0.16) : 0;
    const glideFreq = 120 + Math.min(360, maxSpeed * 42);
    this.glideGain.gain.setTargetAtTime(glideLevel, now, 0.04);
    this.glideFilter.frequency.setTargetAtTime(glideFreq, now, 0.05);

    if (sweepIntensity > 0.04 && maxSpeed > 0.1) {
      this.sweepPhase += dt * (18 + sweepIntensity * 14);
      const strokePulse = 0.55 + 0.45 * Math.abs(Math.sin(this.sweepPhase));
      const swLevel = sweepIntensity * strokePulse * 0.15;
      const swFreq = 1850 + strokePulse * 1150;
      this.sweepGain.gain.setTargetAtTime(swLevel, now, 0.02);
      this.sweepFilter.frequency.setTargetAtTime(swFreq, now, 0.02);
    } else {
      this.sweepGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  /** Crisp modal granite-on-granite clack scaled by collision impulse. */
  playGraniteClack(impulse) {
    if (!this.ready || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const strength = Math.max(0.12, Math.min(1, impulse / 5.2));

    // Modal resonant granite partials (~940 Hz, ~2180 Hz, ~3850 Hz)
    const freqs = [920 + Math.random() * 60, 2140 + Math.random() * 110, 3780 + Math.random() * 180];
    const gains = [0.22, 0.16, 0.09];
    const decays = [0.065, 0.042, 0.024];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.86, now + decays[idx]);
      g.gain.setValueAtTime(gains[idx] * strength, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + decays[idx]);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + decays[idx] + 0.01);
    });

    // Short sharp click transient
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'highpass';
      bp.frequency.value = 1400;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.28 * strength, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(now, Math.random() * 0.5, 0.03);
    }
  }

  /** Soft stone delivery push-off sound from the hack. */
  playRelease(weight) {
    if (!this.ready || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + weight * 65, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /** Warm brass bell chord when an end scores or match finishes. */
  playEndChime(isMatchWin = false) {
    if (!this.ready || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = isMatchWin ? [392, 493.88, 587.33, 783.99] : [392, 493.88, 587.33];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }
}
