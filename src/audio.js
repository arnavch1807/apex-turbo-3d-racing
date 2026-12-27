/**
 * Procedural Web Audio engine: dual-oscillator engine, turbo/nitro whoosh,
 * tire screech, curb rumble, crowd ambiance & cheers, and race stingers.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.initialized = false;

    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.engineFilter = null;

    this.screechGain = null;
    this.nitroGain = null;
    this.curbGain = null;
    this.crowdGain = null;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.35;
    this.masterGain.connect(this.ctx.destination);

    // Dual-oscillator engine
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 27.5;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 240;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();
    this.engineSubOsc.start();

    // Shared white noise buffer for screech, nitro whoosh, and crowd
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Tire screech
    const screechSrc = this.ctx.createBufferSource();
    screechSrc.buffer = noiseBuffer;
    screechSrc.loop = true;
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1450;
    screechFilter.Q.value = 4.2;
    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0.0;
    screechSrc.connect(screechFilter);
    screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.masterGain);
    screechSrc.start();

    // Nitro whoosh
    const nitroSrc = this.ctx.createBufferSource();
    nitroSrc.buffer = noiseBuffer;
    nitroSrc.loop = true;
    const nitroFilter = this.ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 650;
    nitroFilter.Q.value = 1.4;
    this.nitroGain = this.ctx.createGain();
    this.nitroGain.gain.value = 0.0;
    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.masterGain);
    nitroSrc.start();

    // Background crowd roar
    const crowdSrc = this.ctx.createBufferSource();
    crowdSrc.buffer = noiseBuffer;
    crowdSrc.loop = true;
    const crowdFilter = this.ctx.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 480;
    crowdFilter.Q.value = 0.9;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.0;
    crowdSrc.connect(crowdFilter);
    crowdFilter.connect(this.crowdGain);
    this.crowdGain.connect(this.masterGain);
    crowdSrc.start();

    // Curb rumble
    const curbOsc = this.ctx.createOscillator();
    curbOsc.type = 'square';
    curbOsc.frequency.value = 34;
    const curbFilter = this.ctx.createBiquadFilter();
    curbFilter.type = 'lowpass';
    curbFilter.frequency.value = 110;
    this.curbGain = this.ctx.createGain();
    this.curbGain.gain.value = 0.0;
    curbOsc.connect(curbFilter);
    curbFilter.connect(this.curbGain);
    this.curbGain.connect(this.masterGain);
    curbOsc.start();

    this.initialized = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.35, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  updateEngine(speed, isBoosting, isDrifting, onCurb, nearCrowd, active) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.06);
      this.curbGain.gain.setTargetAtTime(0, now, 0.04);
      this.crowdGain.gain.setTargetAtTime(0, now, 0.15);
      return;
    }

    const absSpeed = Math.abs(speed);
    const gearRatio = (absSpeed % 15) / 15;
    const baseFreq = 50 + absSpeed * 1.65 + gearRatio * 24 + (isBoosting ? 30 : 0);

    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(230 + absSpeed * 13 + (isBoosting ? 480 : 0), now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.15 + (isBoosting ? 0.06 : 0), now, 0.06);

    this.screechGain.gain.setTargetAtTime(isDrifting && absSpeed > 15 ? 0.13 : 0.0, now, 0.04);
    this.nitroGain.gain.setTargetAtTime(isBoosting ? 0.16 : 0.0, now, 0.05);
    this.curbGain.gain.setTargetAtTime(onCurb && absSpeed > 8 ? 0.11 : 0.0, now, 0.03);
    this.crowdGain.gain.setTargetAtTime(nearCrowd ? 0.09 : 0.025, now, 0.25);
  }

  playTone(freq, duration = 0.14, type = 'sine', volume = 0.3) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  playCollision() {
    this.playTone(92, 0.18, 'triangle', 0.36);
  }

  playBoostPad() {
    this.playTone(523.25, 0.1, 'sawtooth', 0.18);
    setTimeout(() => this.playTone(783.99, 0.18, 'sawtooth', 0.2), 70);
  }

  playGearShift() {
    this.playTone(130, 0.06, 'sine', 0.12);
  }

  playCountdown(go = false) {
    this.playTone(go ? 880 : 440, go ? 0.38 : 0.16, 'square', 0.22);
  }

  playLapChime() {
    this.playTone(587.33, 0.12, 'triangle', 0.26);
    setTimeout(() => this.playTone(880, 0.24, 'triangle', 0.26), 110);
  }

  playFinishFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.25, 'triangle', 0.26), idx * 100);
    });
  }
}
