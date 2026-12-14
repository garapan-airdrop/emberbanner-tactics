"use strict";
/* ============================================================
   AUDIO — fully synthesized WebAudio SFX + generative music.
   No audio files, no network. Starts on first user gesture.
   ============================================================ */
var AudioSys = (function () {
  var ctx = null;
  var master = null;
  var musicGain = null;
  var sfxGain = null;
  var musicTimer = null;
  var chordStep = 0;
  var mood = "title"; // title | battle | boss | calm
  var volume = 0.7;
  var muted = false;
  var unlocked = false;   // set on first user gesture (autoplay policy)
  var desiredMood = null; // music requested before unlock

  function ensure() {
    if (!unlocked) return false;
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return true;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume;
      master.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.32;
      musicGain.connect(master);
      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.9;
      sfxGain.connect(master);
      return true;
    } catch (e) {
      return false;
    }
  }

  function tone(freq, dur, type, vol, slideTo, dest, delay) {
    if (!ensure()) return;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest || sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol, filterFreq, delay) {
    if (!ensure()) return;
    var t0 = ctx.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFreq || 1200;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol || 0.25, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(sfxGain);
    src.start(t0);
  }

  var sfx = {
    click: function () { tone(660, 0.07, "triangle", 0.12); },
    select: function () { tone(880, 0.09, "triangle", 0.14); tone(1320, 0.08, "sine", 0.08, null, null, 0.04); },
    move: function () { noise(0.12, 0.08, 700); tone(220, 0.1, "sine", 0.05, 180); },
    sword: function () { noise(0.16, 0.22, 3800); tone(1400, 0.14, "sawtooth", 0.05, 300); },
    bow: function () { tone(900, 0.16, "sine", 0.12, 240); noise(0.1, 0.1, 2400); },
    magic: function () { tone(520, 0.3, "sine", 0.16, 1560); tone(780, 0.34, "triangle", 0.1, 2080, null, 0.05); },
    fire: function () { noise(0.5, 0.3, 900); tone(160, 0.45, "sawtooth", 0.1, 60); },
    ice: function () { tone(1900, 0.28, "sine", 0.12, 900); tone(2400, 0.2, "triangle", 0.08, 1200, null, 0.06); },
    lightning: function () { noise(0.28, 0.32, 6000); tone(2200, 0.22, "square", 0.05, 200); },
    heal: function () { tone(523, 0.3, "sine", 0.14); tone(659, 0.3, "sine", 0.14, null, null, 0.1); tone(784, 0.42, "sine", 0.16, null, null, 0.2); },
    hurt: function () { tone(180, 0.18, "square", 0.12, 90); noise(0.12, 0.14, 800); },
    crit: function () { tone(1560, 0.2, "square", 0.1, 780); noise(0.24, 0.26, 4200); tone(1046, 0.3, "triangle", 0.16, null, null, 0.05); },
    death: function () { tone(320, 0.6, "triangle", 0.18, 60); noise(0.4, 0.14, 500); },
    explosion: function () { noise(0.8, 0.5, 420); tone(90, 0.8, "sine", 0.4, 34); },
    levelup: function () {
      [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.34, "triangle", 0.16, null, null, i * 0.11); });
    },
    coin: function () { tone(1318, 0.12, "square", 0.07); tone(1760, 0.22, "square", 0.07, null, null, 0.07); },
    victory: function () {
      [392, 523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.55, "triangle", 0.18, null, null, i * 0.16); });
    },
    defeat: function () {
      [392, 370, 349, 311].forEach(function (f, i) { tone(f, 0.6, "triangle", 0.16, null, null, i * 0.22); });
    },
    horn: function () { tone(196, 0.7, "sawtooth", 0.1, 196); tone(294, 0.7, "sawtooth", 0.08, 294, null, 0.02); },
    ultimate: function () {
      tone(262, 0.8, "sawtooth", 0.08, 1046);
      tone(392, 0.8, "triangle", 0.14, 1568, null, 0.08);
      noise(0.7, 0.16, 2600, 0.1);
    },
    error: function () { tone(160, 0.2, "square", 0.1, 120); },
    achievement: function () {
      [784, 988, 1175].forEach(function (f, i) { tone(f, 0.3, "sine", 0.15, null, null, i * 0.09); });
    }
  };

  /* Generative music: slow modal chord pads + sparse plucks.
     Progressions differ per mood; everything is synthesized. */
  var progressions = {
    title: [[220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.7], [164.8, 207.7, 246.9]],
    calm:  [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6], [246.9, 293.7, 370.0], [196.0, 246.9, 293.7]],
    battle: [[220.0, 261.6, 311.1], [207.7, 261.6, 311.1], [174.6, 220.0, 261.6], [196.0, 233.1, 293.7]],
    boss:  [[146.8, 174.6, 220.0], [138.6, 174.6, 207.7], [130.8, 164.8, 196.0], [155.6, 185.0, 233.1]]
  };
  var scales = {
    title: [440, 523.3, 587.3, 659.3, 784, 880],
    calm: [523.3, 587.3, 659.3, 784, 880, 1046.5],
    battle: [440, 466.2, 523.3, 587.3, 622.3, 698.5],
    boss: [293.7, 311.1, 349.2, 392, 466.2, 587.3]
  };

  function playChord() {
    if (!ctx || muted) return;
    var prog = progressions[mood] || progressions.title;
    var chord = prog[chordStep % prog.length];
    chordStep++;
    var dur = mood === "boss" ? 2.6 : 3.6;
    chord.forEach(function (freq, i) {
      tone(freq, dur, "triangle", 0.055, null, musicGain, i * 0.06);
      tone(freq * 2, dur * 0.8, "sine", 0.018, null, musicGain, i * 0.06 + 0.1);
    });
    // sparse melody pluck
    if (Math.random() < 0.75) {
      var scale = scales[mood] || scales.title;
      var note = scale[Math.floor(Math.random() * scale.length)];
      tone(note, 1.1, "sine", 0.05, null, musicGain, 0.4 + Math.random() * 1.2);
      if (Math.random() < 0.4) {
        var note2 = scale[Math.floor(Math.random() * scale.length)];
        tone(note2, 0.9, "sine", 0.035, null, musicGain, 1.4 + Math.random() * 1.0);
      }
    }
    // soft war drum in battle moods
    if (mood === "battle" || mood === "boss") {
      tone(72, 0.32, "sine", 0.16, 44, musicGain, 0);
      tone(72, 0.32, "sine", 0.12, 44, musicGain, dur / 2);
    }
  }

  function startMusic(newMood) {
    mood = newMood || mood;
    desiredMood = mood;
    if (!ensure()) return;
    if (musicTimer) return;
    playChord();
    musicTimer = setInterval(playChord, mood === "boss" ? 2600 : 3600);
  }
  function setMood(newMood) {
    if (mood === newMood) return;
    mood = newMood;
    chordStep = 0;
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
      startMusic(newMood);
    }
  }
  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
  }

  return {
    unlock: function () {
      // only a genuine user gesture may create the AudioContext
      if (typeof navigator !== "undefined" && navigator.userActivation &&
          !navigator.userActivation.isActive && !navigator.userActivation.hasBeenActive) {
        return;
      }
      unlocked = true;
      if (ensure() && desiredMood && !musicTimer) startMusic(desiredMood);
    },
    play: function (name) { if (sfx[name]) sfx[name](); },
    startMusic: startMusic,
    setMood: setMood,
    stopMusic: stopMusic,
    setVolume: function (v) {
      volume = DATA.clamp(v, 0, 1);
      if (master) master.gain.value = muted ? 0 : volume;
    },
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : volume;
    },
    isMuted: function () { return muted; },
    getVolume: function () { return volume; }
  };
})();
