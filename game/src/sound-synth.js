// sound-synth.js — every sound is generated with WebAudio oscillators.
// No audio files, no network: steps, bumps, pickups, the Warden, the finish.

export class SoundSynth {
  constructor() {
    this.context = null;
    this.lastStepAt = 0;
  }

  ensureAudio() {
    if (!this.context) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) this.context = new AudioCtor();
    }
    if (this.context && this.context.state === "suspended") this.context.resume();
    return this.context;
  }

  tone(frequency, seconds, type = "sine", volume = 0.08, slideTo = null, delay = 0) {
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }

  stepTick() {
    const now = performance.now();
    if (now - this.lastStepAt < 90) return;
    this.lastStepAt = now;
    this.tone(190 + Math.random() * 40, 0.05, "triangle", 0.018);
  }

  wallBump() {
    this.tone(82, 0.14, "square", 0.05, 55);
  }

  deadEndSting() {
    this.tone(220, 0.28, "sawtooth", 0.045, 110);
    this.tone(165, 0.34, "sine", 0.06, 82, 0.05);
  }

  pickupChime() {
    this.tone(660, 0.12, "sine", 0.07);
    this.tone(990, 0.18, "sine", 0.07, null, 0.08);
  }

  keyFanfare() {
    [523, 659, 784, 1046].forEach((note, i) => this.tone(note, 0.22, "triangle", 0.08, null, i * 0.09));
  }

  gateUnlock() {
    this.tone(392, 0.16, "square", 0.04);
    this.tone(587, 0.3, "triangle", 0.08, null, 0.12);
  }

  hammerBreak() {
    this.tone(120, 0.3, "square", 0.1, 45);
    this.tone(880, 0.1, "sawtooth", 0.03, 220, 0.02);
  }

  chalkScratch() {
    this.tone(1400, 0.07, "sawtooth", 0.015, 900);
  }

  wardenCatch() {
    this.tone(98, 0.55, "sawtooth", 0.09, 49);
    this.tone(147, 0.5, "square", 0.05, 73, 0.06);
  }

  floorClear() {
    [440, 554, 659, 880].forEach((note, i) => this.tone(note, 0.3, "triangle", 0.08, null, i * 0.11));
  }

  winChord() {
    [523, 659, 784, 1046, 1318].forEach((note, i) => this.tone(note, 0.7, "triangle", 0.09, null, i * 0.14));
  }

  lightDied() {
    this.tone(330, 1.1, "sine", 0.09, 55);
  }

  buttonClick() {
    this.tone(740, 0.07, "triangle", 0.05);
  }
}
