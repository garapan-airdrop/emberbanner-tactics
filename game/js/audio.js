// Ashfall Banner — tiny WebAudio synth: hits, heals, turn chimes.
// No audio files; every sound is two oscillators and an envelope.
"use strict";

var Sound = { ctx: null, muted: false };
function soundInit() {
  if (Sound.ctx) return;
  try { Sound.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
  catch (e) { Sound.ctx = null; }
}
function tone(freq, dur, type, vol, slideTo) {
  if (!Sound.ctx || Sound.muted) return;
  var t = Sound.ctx.currentTime;
  var osc = Sound.ctx.createOscillator(), gain = Sound.ctx.createGain();
  osc.type = type || "triangle"; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(vol || 0.12, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain); gain.connect(Sound.ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}
function sfx(name) {
  if (Sound.muted) return;
  soundInit();
  if (name === "select") tone(660, 0.07, "sine", 0.06);
  else if (name === "move") tone(330, 0.12, "sine", 0.05, 440);
  else if (name === "hit") { tone(180, 0.16, "square", 0.1, 70); tone(90, 0.2, "triangle", 0.12, 50); }
  else if (name === "crit") { tone(880, 0.2, "square", 0.1, 1400); tone(160, 0.25, "square", 0.12, 60); }
  else if (name === "miss") tone(520, 0.14, "sine", 0.05, 240);
  else if (name === "heal") { tone(523, 0.18, "sine", 0.08); setTimeout(function () { tone(784, 0.24, "sine", 0.08); }, 90); }
  else if (name === "death") tone(220, 0.45, "triangle", 0.12, 55);
  else if (name === "turn") tone(440, 0.1, "triangle", 0.07, 587);
  else if (name === "ult") { tone(392, 0.3, "sawtooth", 0.07, 784); tone(784, 0.35, "triangle", 0.09, 1175); }
  else if (name === "victory") [523, 659, 784, 1047].forEach(function (f, i) {
    setTimeout(function () { tone(f, 0.32, "triangle", 0.1); }, i * 140); });
  else if (name === "defeat") [392, 330, 262, 196].forEach(function (f, i) {
    setTimeout(function () { tone(f, 0.36, "triangle", 0.1); }, i * 170); });
}
