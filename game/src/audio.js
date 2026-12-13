// Emberbanner sound: every effect and the music loop are synthesised with WebAudio.
// No audio files, no network. The context starts on the first user gesture; M mutes.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.step = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    // Browsers refuse (and warn) before a real user gesture; wait for one.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startMusic();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur, type, vol, slideTo, delay) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol || 0.15, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  noise(dur, vol, freq, delay) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const len = Math.max(1, (dur * this.ctx.sampleRate) | 0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq || 800;
    const gain = this.ctx.createGain(); gain.gain.value = vol || 0.2;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  select() { this.tone(660, 0.07, 'triangle', 0.08); }
  stepSfx() { this.noise(0.06, 0.05, 300); }
  sword() { this.noise(0.16, 0.22, 2400); this.tone(220, 0.12, 'sawtooth', 0.06, 90); }
  bow() { this.tone(900, 0.14, 'triangle', 0.1, 300); this.noise(0.1, 0.08, 1800); }
  hit() { this.noise(0.14, 0.26, 500); this.tone(140, 0.16, 'square', 0.1, 70); }
  miss() { this.noise(0.12, 0.1, 3000); }
  heal() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.1, null, i * 0.09)); }
  blast() { this.noise(0.45, 0.34, 220); this.tone(90, 0.4, 'sawtooth', 0.14, 40); }
  shield() { this.tone(392, 0.25, 'triangle', 0.12); this.tone(587, 0.3, 'triangle', 0.08, null, 0.08); }
  horn() { [196, 262, 392].forEach((f, i) => this.tone(f, 0.34, 'sawtooth', 0.07, null, i * 0.13)); }
  enemyHorn() { [233, 196, 147].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.07, null, i * 0.12)); }
  death() { this.tone(330, 0.5, 'triangle', 0.12, 82); }
  victory() { [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.13, null, i * 0.14)); }
  defeat() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.45, 'triangle', 0.12, null, i * 0.18)); }

  // A slow ember-camp loop: low drone root, sparse plucked fifths. Deliberately
  // quiet so it sits under the effects; stops cleanly when muted via master gain.
  startMusic() {
    if (this.musicTimer) return;
    const roots = [110, 98, 87.3, 98];
    const plucks = [440, 523.25, 659.25, 587.33, 523.25, 392];
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.muted) return;
      const bar = (this.step / 4) | 0;
      if (this.step % 4 === 0) this.tone(roots[bar % 4], 2.6, 'triangle', 0.055);
      if (this.step % 2 === 0) this.tone(plucks[(this.step * 7) % plucks.length], 0.7, 'sine', 0.035);
      this.step++;
    }, 620);
  }
}
