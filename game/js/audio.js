// audio.js — fully synthesized WebAudio: a modal lute-and-drum loop plus battle sound effects.
// No audio files, no network. Everything starts on the first user gesture, as browsers require.

export class SoundEngine {
  constructor() {
    this.ctx = null; this.muted = false; this.musicTimer = null; this.beatStep = 0; this.intensity = 0;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.16; this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.6; this.sfxGain.connect(this.master);
    this.startMusic();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.5; }
  tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, dest = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(dest || this.sfxGain);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  noise(dur, { vol = 0.2, freq = 1200, q = 0.8, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfxGain); src.start(t);
  }
  // D dorian war-lute: plucked melody over a drone, drums when intensity rises in battle.
  startMusic() {
    const scale = [146.83, 164.81, 174.61, 196.0, 220.0, 246.94, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0];
    const melody = [0, 2, 4, 3, 2, 1, 2, -1, 0, 2, 4, 7, 6, 4, 3, 2, 0, 2, 4, 3, 5, 4, 2, 1, 2, 1, 0, -1, -1, -1, 0, -1];
    const bass = [0, -1, -1, 0, -1, -1, 3, -1, 0, -1, -1, 0, -1, 4, 3, 2];
    const tick = () => {
      if (!this.ctx) return;
      const s = this.beatStep++;
      const m = melody[s % melody.length];
      if (m >= 0) this.tone(scale[m] * 2, 0.42, { type: 'triangle', vol: 0.10, dest: this.musicGain });
      if (s % 2 === 0) {
        const b = bass[(s / 2) % bass.length];
        if (b >= 0) this.tone(scale[b] / 2, 0.9, { type: 'sine', vol: 0.16, dest: this.musicGain });
      }
      if (this.intensity > 0 && s % 4 === 0) this.noise(0.12, { vol: 0.05 + this.intensity * 0.03, freq: 180, q: 1.4 });
      if (this.intensity > 1 && s % 4 === 2) this.noise(0.07, { vol: 0.045, freq: 900, q: 2 });
      this.musicTimer = setTimeout(tick, 300);
    };
    tick();
  }
  // ---- named effects the controller calls ----
  click() { this.tone(660, 0.07, { type: 'triangle', vol: 0.08 }); }
  select() { this.tone(523, 0.1, { type: 'triangle', vol: 0.1 }); this.tone(784, 0.12, { type: 'triangle', vol: 0.07, delay: 0.05 }); }
  step() { this.noise(0.05, { vol: 0.035, freq: 500, q: 1 }); }
  swing() { this.noise(0.16, { vol: 0.14, freq: 2400, q: 3 }); }
  hit() { this.noise(0.14, { vol: 0.2, freq: 700 }); this.tone(140, 0.16, { type: 'square', vol: 0.1, slide: -70 }); }
  crit() { this.noise(0.22, { vol: 0.26, freq: 1600 }); this.tone(880, 0.25, { type: 'sawtooth', vol: 0.08, slide: -500 }); }
  miss() { this.noise(0.2, { vol: 0.08, freq: 3200, q: 4 }); }
  bow() { this.tone(1200, 0.18, { type: 'sine', vol: 0.07, slide: -700 }); this.noise(0.1, { vol: 0.06, freq: 2800, q: 3 }); }
  fire() { this.noise(0.5, { vol: 0.22, freq: 600, q: 0.6 }); this.tone(90, 0.45, { type: 'sine', vol: 0.18, slide: -40 }); }
  frost() { this.tone(1560, 0.35, { type: 'sine', vol: 0.09, slide: 500 }); this.noise(0.3, { vol: 0.07, freq: 5200, q: 2 }); }
  heal() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.3, { type: 'sine', vol: 0.09, delay: i * 0.09 })); }
  buff() { [392, 523, 659].forEach((f, i) => this.tone(f, 0.28, { type: 'triangle', vol: 0.09, delay: i * 0.08 })); }
  debuff() { this.tone(330, 0.35, { type: 'sawtooth', vol: 0.06, slide: -160 }); }
  explosion() { this.noise(0.7, { vol: 0.34, freq: 300, q: 0.5 }); this.tone(60, 0.65, { type: 'sine', vol: 0.3, slide: -25 }); }
  death() { this.tone(220, 0.5, { type: 'triangle', vol: 0.13, slide: -150 }); this.noise(0.35, { vol: 0.1, freq: 400 }); }
  levelup() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, { type: 'triangle', vol: 0.11, delay: i * 0.11 })); }
  victory() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, { type: 'triangle', vol: 0.13, delay: i * 0.16 })); }
  defeat() { [392, 370, 330, 262].forEach((f, i) => this.tone(f, 0.6, { type: 'triangle', vol: 0.12, delay: i * 0.22 })); }
  telegraph() { this.tone(98, 0.5, { type: 'sawtooth', vol: 0.1 }); this.tone(104, 0.5, { type: 'sawtooth', vol: 0.1, delay: 0.06 }); }
  turn() { this.tone(440, 0.14, { type: 'triangle', vol: 0.08 }); this.tone(587, 0.18, { type: 'triangle', vol: 0.08, delay: 0.09 }); }
}
