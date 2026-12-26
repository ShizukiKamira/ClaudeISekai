// ---------------------------------------------------------------------------
// Audio: every effect and all music is synthesized with WebAudio. Nothing is
// created until the player first clicks or presses a key (browsers require
// that), and if WebAudio is missing or refuses, the game just stays silent.
// ---------------------------------------------------------------------------

const AudioSys = {
  ac: null,
  failed: false,
  master: null, // -> limiter -> speakers
  sfxBus: null,
  musicBus: null,
  reverb: null,
  noise: null, // one second of white noise shared by every effect
};

function startAudio() {
  if (AudioSys.failed) return;
  try {
    if (!AudioSys.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        AudioSys.failed = true;
        return;
      }
      buildAudioGraph(new AC());
    }
    if (AudioSys.ac.state !== "running" && !document.hidden) AudioSys.ac.resume().catch(() => {});
  } catch (e) {
    disableAudio(e);
  }
}

function disableAudio(e) {
  console.warn("Audio disabled:", e);
  AudioSys.failed = true;
  AudioSys.ac = null;
}

function buildAudioGraph(ac) {
  AudioSys.ac = ac;
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 6;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.16;
  limiter.connect(ac.destination);
  AudioSys.master = ac.createGain();
  AudioSys.master.connect(limiter);
  AudioSys.sfxBus = ac.createGain();
  AudioSys.sfxBus.connect(AudioSys.master);
  AudioSys.musicBus = ac.createGain();
  AudioSys.musicBus.connect(AudioSys.master);

  AudioSys.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const data = AudioSys.noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  // Two seconds of decaying noise makes a serviceable forest-hollow reverb.
  const tail = ac.createBuffer(2, Math.floor(ac.sampleRate * 2.2), ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = tail.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  AudioSys.reverb = ac.createConvolver();
  AudioSys.reverb.buffer = tail;
  const wet = ac.createGain();
  wet.gain.value = 0.5;
  AudioSys.reverb.connect(wet).connect(AudioSys.musicBus);
  applyAudioSettings();
}

// Squared so the slider feels even across its range.
function applyAudioSettings() {
  if (!AudioSys.ac) return;
  const at = AudioSys.ac.currentTime;
  AudioSys.master.gain.setTargetAtTime(GameSettings.mute ? 0 : GameSettings.master ** 2, at, 0.03);
  AudioSys.sfxBus.gain.setTargetAtTime(GameSettings.sfx ** 2, at, 0.03);
  AudioSys.musicBus.gain.setTargetAtTime(GameSettings.music ** 2, at, 0.03);
}

for (const type of ["pointerdown", "keydown", "touchend"]) {
  window.addEventListener(type, startAudio, { capture: true, passive: true });
}
document.addEventListener("visibilitychange", () => {
  if (!AudioSys.ac) return;
  if (document.hidden) AudioSys.ac.suspend().catch(() => {});
  else AudioSys.ac.resume().catch(() => {});
});

// ---------------------------------------------------------------------------
// Voices. `out` is where the voice connects, `t` when it starts.
// ---------------------------------------------------------------------------

function synthEnvelope(out, t, vol, attack, dur) {
  const g = AudioSys.ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
  g.connect(out);
  return g;
}

// A pitched note, optionally gliding `from` -> `to` and wobbling by
// `vibrato` Hz at `vibratoRate`.
function synthTone(out, t, { type = "triangle", from, to = from, dur, vol, attack = 0.005, vibrato = 0, vibratoRate = 6 }) {
  const osc = AudioSys.ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  if (vibrato) {
    const lfo = AudioSys.ac.createOscillator();
    const depth = AudioSys.ac.createGain();
    lfo.frequency.value = vibratoRate;
    depth.gain.value = vibrato;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  osc.connect(synthEnvelope(out, t, vol, attack, dur));
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

// Filtered noise, the filter sweeping `from` -> `to`.
function synthNoise(out, t, { filter = "bandpass", from, to = from, q = 1, dur, vol, attack = 0.004 }) {
  const src = AudioSys.ac.createBufferSource();
  src.buffer = AudioSys.noise;
  src.loop = true;
  const f = AudioSys.ac.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  if (to !== from) f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  src.connect(f).connect(synthEnvelope(out, t, vol, attack, dur));
  src.start(t, Math.random() * 0.9);
  src.stop(t + dur + 0.05);
}

function midiHz(note) {
  return 440 * 2 ** ((note - 69) / 12);
}

// ---------------------------------------------------------------------------
// Effects: id -> fn(out, t, r), r being this play's pitch variation (about 1)
// ---------------------------------------------------------------------------

const synthArpeggio = (out, t, notes, gap, opts) =>
  notes.forEach((n, i) => synthTone(out, t + i * gap, { ...opts, from: midiHz(n) * (opts.r || 1) }));

const SOUND_EFFECTS = {
  swing: (o, t, r) => synthNoise(o, t, { from: 600 * r, to: 2100 * r, q: 1.4, dur: 0.16, vol: 0.32, attack: 0.05 }),
  hit: (o, t, r) => {
    synthTone(o, t, { from: 190 * r, to: 70, dur: 0.12, vol: 0.5 });
    synthNoise(o, t, { filter: "lowpass", from: 1600 * r, to: 500, dur: 0.07, vol: 0.4 });
  },
  crit: (o, t, r) => {
    synthTone(o, t, { from: 240 * r, to: 60, dur: 0.18, vol: 0.55 });
    synthNoise(o, t, { filter: "highpass", from: 2600, dur: 0.09, vol: 0.28 });
    synthTone(o, t + 0.015, { type: "square", from: 990 * r, to: 1480 * r, dur: 0.14, vol: 0.09 });
  },
  kill: (o, t, r) => {
    synthTone(o, t, { type: "sawtooth", from: 260 * r, to: 48, dur: 0.3, vol: 0.2 });
    synthNoise(o, t, { filter: "lowpass", from: 1100, to: 180, dur: 0.28, vol: 0.45 });
    synthTone(o, t + 0.05, { from: 130 * r, to: 52, dur: 0.24, vol: 0.4 });
  },
  hurt: (o, t, r) => {
    synthTone(o, t, { type: "square", from: 250 * r, to: 110, dur: 0.17, vol: 0.13 });
    synthTone(o, t, { from: 150 * r, to: 75, dur: 0.2, vol: 0.45 });
    synthNoise(o, t, { from: 700, q: 0.8, dur: 0.09, vol: 0.3 });
  },
  dodge: (o, t, r) => {
    synthNoise(o, t, { filter: "highpass", from: 1800 * r, to: 5200, dur: 0.13, vol: 0.16, attack: 0.03 });
    synthTone(o, t, { type: "sine", from: 520 * r, to: 940 * r, dur: 0.12, vol: 0.14 });
  },
  parry: (o, t, r) => {
    synthNoise(o, t, { filter: "highpass", from: 3500, dur: 0.04, vol: 0.3 });
    [1710, 2330, 3120].forEach((f, i) => synthTone(o, t, { type: "sine", from: f * r, dur: 0.42 - i * 0.1, vol: 0.14 - i * 0.03, attack: 0.002 }));
  },
  dash: (o, t, r) => {
    synthNoise(o, t, { from: 350 * r, to: 2600 * r, q: 0.9, dur: 0.24, vol: 0.34, attack: 0.04 });
    synthTone(o, t, { type: "sine", from: 180 * r, to: 420 * r, dur: 0.18, vol: 0.18 });
  },
  levelup: (o, t) => {
    synthArpeggio(o, t, [60, 64, 67, 72, 76], 0.09, { dur: 0.5, vol: 0.24 });
    synthArpeggio(o, t + 0.45, [72, 76, 79, 84], 0, { type: "sine", dur: 1.2, vol: 0.12, attack: 0.05 });
    synthNoise(o, t + 0.4, { filter: "highpass", from: 5000, to: 9000, dur: 0.7, vol: 0.04, attack: 0.2 });
  },
  death: (o, t) => {
    [67, 63, 60, 55].forEach((n, i) => synthTone(o, t + i * 0.28, { from: midiHz(n), to: midiHz(n) * 0.97, dur: 0.75, vol: 0.24, attack: 0.02 }));
    synthTone(o, t + 1.1, { type: "sine", from: 98, to: 45, dur: 1.4, vol: 0.4, attack: 0.05 });
  },
  door: (o, t, r) => {
    synthNoise(o, t, { from: 380 * r, to: 620 * r, q: 9, dur: 0.26, vol: 0.7, attack: 0.05 });
    synthTone(o, t + 0.24, { from: 120 * r, to: 62, dur: 0.16, vol: 0.55 });
    synthNoise(o, t + 0.24, { filter: "lowpass", from: 900, dur: 0.05, vol: 0.35 });
  },
  travel: (o, t) => {
    synthNoise(o, t, { filter: "lowpass", from: 300, to: 1500, dur: 0.7, vol: 0.4, attack: 0.3 });
    synthArpeggio(o, t + 0.28, [57, 64, 69, 76], 0.1, { type: "sine", dur: 1.1, vol: 0.11, attack: 0.04 });
  },
  open: (o, t, r) => {
    synthTone(o, t, { from: 330 * r, to: 300, dur: 0.06, vol: 0.28 });
    synthTone(o, t + 0.07, { from: 494 * r, dur: 0.12, vol: 0.22 });
    synthNoise(o, t, { from: 1500, q: 2, dur: 0.05, vol: 0.18 });
  },
  chop: (o, t, r) => {
    synthNoise(o, t, { from: 760 * r, q: 4, dur: 0.07, vol: 0.9 });
    synthTone(o, t, { from: 175 * r, to: 95, dur: 0.1, vol: 0.45 });
  },
  break: (o, t, r) => {
    [0, 0.05, 0.11, 0.19].forEach((d, i) => synthNoise(o, t + d, { from: (1300 - i * 260) * r, q: 1.6, dur: 0.09, vol: 0.5 - i * 0.08 }));
    synthTone(o, t, { from: 120 * r, to: 48, dur: 0.28, vol: 0.45 });
  },
  forage: (o, t, r) => [0, 0.07, 0.15].forEach((d, i) => synthNoise(o, t + d, { from: (3000 + i * 700) * r, q: 0.8, dur: 0.09, vol: 0.16, attack: 0.03 })),
  catch: (o, t, r) => {
    synthNoise(o, t, { from: 900 * r, to: 3200, q: 0.7, dur: 0.3, vol: 0.3, attack: 0.02 });
    synthArpeggio(o, t + 0.16, [67, 74, 79], 0.09, { type: "sine", dur: 0.3, vol: 0.22, r });
  },
  craft: (o, t, r) => [0, 0.17].forEach((d, i) => {
    synthTone(o, t + d, { type: "sine", from: 1180 * r * (1 + i * 0.12), dur: 0.22, vol: 0.16, attack: 0.002 });
    synthTone(o, t + d, { type: "sine", from: 2010 * r, dur: 0.1, vol: 0.08, attack: 0.002 });
    synthTone(o, t + d, { from: 210 * r, to: 130, dur: 0.07, vol: 0.4 });
  }),
  eat: (o, t, r) => [0, 0.12, 0.25].forEach((d) => {
    synthNoise(o, t + d, { from: (1050 + Math.random() * 500) * r, q: 1.6, dur: 0.07, vol: 0.38 });
    synthTone(o, t + d, { from: 190 * r, to: 120, dur: 0.05, vol: 0.18 });
  }),
  drink: (o, t, r) => [0, 0.15, 0.3].forEach((d, i) => synthTone(o, t + d, { type: "sine", from: (280 + i * 50) * r, to: (560 + i * 60) * r, dur: 0.1, vol: 0.3, attack: 0.015 })),
  cast_fire: (o, t, r) => {
    synthNoise(o, t, { filter: "lowpass", from: 300 * r, to: 2400 * r, dur: 0.36, vol: 0.5, attack: 0.06 });
    synthTone(o, t, { type: "sawtooth", from: 95 * r, to: 210 * r, dur: 0.3, vol: 0.09, attack: 0.04 });
  },
  cast_ice: (o, t, r) => {
    [2093, 2637, 3136, 4186].forEach((f, i) => synthTone(o, t + i * 0.035, { type: "sine", from: f * r, to: f * r * 0.98, dur: 0.32, vol: 0.09, attack: 0.002 }));
    synthNoise(o, t, { filter: "highpass", from: 6000, to: 3000, dur: 0.25, vol: 0.1, attack: 0.02 });
  },
  cast_arcane: (o, t, r) => {
    synthTone(o, t, { type: "sine", from: 420 * r, to: 880 * r, dur: 0.34, vol: 0.24, attack: 0.03, vibrato: 90, vibratoRate: 26 });
    synthTone(o, t + 0.05, { type: "triangle", from: 630 * r, to: 1320 * r, dur: 0.28, vol: 0.1, attack: 0.03 });
  },
  cast_holy: (o, t) => {
    [60, 64, 67, 72].forEach((n) => synthTone(o, t, { from: midiHz(n), dur: 0.7, vol: 0.12, attack: 0.14, vibrato: 3, vibratoRate: 5 }));
    synthTone(o, t + 0.18, { type: "sine", from: midiHz(84), dur: 0.6, vol: 0.09, attack: 0.05 });
  },
  arrow: (o, t, r) => {
    synthTone(o, t, { from: 340 * r, to: 165, dur: 0.09, vol: 0.4, attack: 0.002 });
    synthNoise(o, t + 0.02, { from: 2400 * r, to: 4600, q: 2.5, dur: 0.16, vol: 0.22, attack: 0.02 });
  },
  heal: (o, t, r) => synthArpeggio(o, t, [67, 71, 74, 79], 0.07, { type: "sine", dur: 0.42, vol: 0.19, attack: 0.03, r }),
  stun: (o, t, r) => [0, 0.13, 0.26].forEach((d, i) => synthTone(o, t + d, { type: "sine", from: (1150 - i * 140) * r, dur: 0.18, vol: 0.17, vibrato: 60, vibratoRate: 18 })),
  buff: (o, t, r) => {
    synthTone(o, t, { from: 262 * r, to: 392 * r, dur: 0.4, vol: 0.22, attack: 0.08 });
    synthTone(o, t + 0.1, { type: "sine", from: 523 * r, to: 784 * r, dur: 0.42, vol: 0.14, attack: 0.08 });
  },
  quest_accept: (o, t) => {
    synthNoise(o, t, { from: 2200, q: 0.7, dur: 0.12, vol: 0.12, attack: 0.04 });
    synthArpeggio(o, t + 0.08, [62, 69], 0.13, { dur: 0.45, vol: 0.24 });
    synthTone(o, t + 0.21, { type: "sine", from: midiHz(81), dur: 0.5, vol: 0.07 });
  },
  quest_progress: (o, t) => {
    synthTone(o, t, { type: "sine", from: midiHz(76), dur: 0.28, vol: 0.2 });
    synthTone(o, t + 0.07, { type: "sine", from: midiHz(81), dur: 0.3, vol: 0.14 });
  },
  quest_complete: (o, t) => {
    synthArpeggio(o, t, [62, 66, 69], 0.11, { dur: 0.32, vol: 0.24 });
    [74, 78, 81].forEach((n) => synthTone(o, t + 0.36, { from: midiHz(n), dur: 1.1, vol: 0.13, attack: 0.02 }));
    synthTone(o, t + 0.36, { type: "sine", from: midiHz(50), dur: 0.9, vol: 0.25, attack: 0.02 });
  },
  loot: (o, t, r) => {
    synthTone(o, t, { from: 620 * r, to: 930 * r, dur: 0.09, vol: 0.2 });
    synthTone(o, t + 0.05, { type: "sine", from: 1240 * r, dur: 0.14, vol: 0.09 });
  },
  loot_rare: (o, t) => {
    synthArpeggio(o, t, [76, 80, 83, 88, 92], 0.065, { type: "sine", dur: 0.55, vol: 0.15 });
    synthTone(o, t, { from: midiHz(64), dur: 0.7, vol: 0.14, attack: 0.05 });
    synthNoise(o, t + 0.2, { filter: "highpass", from: 7000, dur: 0.5, vol: 0.04, attack: 0.15 });
  },
  equip: (o, t, r) => {
    synthNoise(o, t, { from: 1900 * r, to: 900, q: 1.2, dur: 0.1, vol: 0.32, attack: 0.02 });
    synthTone(o, t + 0.09, { type: "sine", from: 1480 * r, dur: 0.16, vol: 0.12, attack: 0.002 });
    synthTone(o, t + 0.09, { from: 240 * r, to: 170, dur: 0.08, vol: 0.32 });
  },
  coin: (o, t, r) => {
    synthTone(o, t, { type: "square", from: 988 * r, dur: 0.06, vol: 0.06 });
    synthTone(o, t + 0.055, { type: "square", from: 1319 * r, dur: 0.2, vol: 0.06 });
    synthTone(o, t + 0.055, { type: "sine", from: 2637 * r, dur: 0.16, vol: 0.06 });
  },
  boss_roar: (o, t) => {
    synthTone(o, t, { type: "sawtooth", from: 92, to: 41, dur: 1.2, vol: 0.32, attack: 0.12, vibrato: 14, vibratoRate: 21 });
    synthTone(o, t, { type: "square", from: 61, to: 35, dur: 1.1, vol: 0.1, attack: 0.15, vibrato: 9, vibratoRate: 17 });
    synthNoise(o, t, { filter: "lowpass", from: 900, to: 160, dur: 1.1, vol: 0.5, attack: 0.16 });
  },
  telegraph: (o, t, r) => [0, 0.14].forEach((d) => synthTone(o, t + d, { from: 330 * r, to: 560 * r, dur: 0.12, vol: 0.22, attack: 0.02 })),
  explosion: (o, t, r) => {
    synthNoise(o, t, { filter: "lowpass", from: 2600 * r, to: 70, dur: 0.75, vol: 0.8 });
    synthTone(o, t, { type: "sine", from: 105 * r, to: 30, dur: 0.6, vol: 0.6 });
  },
  menu_move: (o, t, r) => synthTone(o, t, { from: 540 * r, dur: 0.045, vol: 0.12, attack: 0.002 }),
  menu_select: (o, t, r) => {
    synthTone(o, t, { from: 540 * r, dur: 0.06, vol: 0.16, attack: 0.002 });
    synthTone(o, t + 0.05, { from: 810 * r, dur: 0.1, vol: 0.14, attack: 0.002 });
  },
  place: (o, t, r) => {
    synthNoise(o, t, { filter: "lowpass", from: 700 * r, to: 180, dur: 0.12, vol: 0.4 });
    synthTone(o, t, { type: "sine", from: 150 * r, to: 80, dur: 0.12, vol: 0.3 });
  },
  till: (o, t, r) => [0, 0.09].forEach((d, i) => synthNoise(o, t + d, { from: (900 - i * 350) * r, to: 260, q: 0.9, dur: 0.13, vol: 0.34 })),
  plant: (o, t, r) => [0, 0.06].forEach((d) => synthNoise(o, t + d, { from: 1500 * r, to: 700, q: 1.6, dur: 0.07, vol: 0.22 })),
  pour: (o, t, r) => {
    synthNoise(o, t, { from: 1900 * r, to: 900, q: 1.2, dur: 0.34, vol: 0.2, attack: 0.05 });
    [0, 0.1, 0.19].forEach((d, i) => synthTone(o, t + d, { type: "sine", from: (420 + i * 90) * r, to: 640 * r, dur: 0.09, vol: 0.08 }));
  },
  thunder: (o, t, r) => {
    synthNoise(o, t, { filter: "lowpass", from: 420 * r, to: 60, dur: 2.6, vol: 0.5, attack: 0.18 });
    synthNoise(o, t + 0.5, { filter: "lowpass", from: 200 * r, to: 45, dur: 2.4, vol: 0.4, attack: 0.4 });
  },
  error: (o, t) => {
    synthTone(o, t, { type: "square", from: 208, dur: 0.09, vol: 0.08 });
    synthTone(o, t + 0.1, { type: "square", from: 165, dur: 0.15, vol: 0.08 });
  },
};

// The same effect can't restart faster than its gap (long or announcing
// sounds get a longer one), and a crowd of different ones in the same instant
// is thinned out and turned down rather than stacked.
const SOUND_GAP_MS = 55;
const SOUND_GAPS = {
  boss_roar: 2500, thunder: 3000, death: 1500, levelup: 700, quest_complete: 700, quest_accept: 500, loot_rare: 350,
  explosion: 120, kill: 80, coin: 90, loot: 110, door: 300, error: 180, quest_progress: 200, open: 150,
};
const SOUND_CROWD_MS = 70;
const SOUND_CROWD_MAX = 6;
const soundLastAt = {};
let soundRecent = [];

function playEffect(id) {
  const fn = SOUND_EFFECTS[id];
  if (!fn || !AudioSys.ac || AudioSys.ac.state !== "running") return;
  const now = performance.now();
  if (now - (soundLastAt[id] ?? -1e9) < (SOUND_GAPS[id] || SOUND_GAP_MS)) return;
  soundRecent = soundRecent.filter((at) => now - at < SOUND_CROWD_MS);
  if (soundRecent.length >= SOUND_CROWD_MAX) return;
  soundLastAt[id] = now;
  const level = 1 / Math.sqrt(1 + soundRecent.length);
  soundRecent.push(now);
  try {
    renderEffect(id, AudioSys.ac.currentTime + 0.005, level);
  } catch (e) {
    disableAudio(e);
  }
}

function renderEffect(id, t, level) {
  const out = AudioSys.ac.createGain();
  out.gain.value = level;
  out.connect(AudioSys.sfxBus);
  SOUND_EFFECTS[id](out, t, 0.94 + Math.random() * 0.12);
}

setSoundPlayer(playEffect);

// ---------------------------------------------------------------------------
// Music. Each mood is a slow generative piece: a chord loop, a bass, and a
// short motif that is repeated for a few bars, answered, then replaced. The
// scheduler writes a fraction of a second ahead; changing mood fades the old
// piece out under the new one.
// ---------------------------------------------------------------------------

function musicPad(out, t, notes, dur, vol, cutoff) {
  const f = AudioSys.ac.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = cutoff;
  f.connect(out);
  for (const n of notes) {
    for (const cents of [-6, 6]) {
      const osc = AudioSys.ac.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = midiHz(n);
      osc.detune.value = cents;
      const g = AudioSys.ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
      g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.15);
      osc.connect(g).connect(f);
      osc.start(t);
      osc.stop(t + dur * 1.2);
    }
  }
}

// A struck, bell-like note: a sine with a quickly fading overtone.
function musicBell(out, t, note, dur, vol, overtone = 3.01) {
  const hz = midiHz(note);
  synthTone(out, t, { type: "sine", from: hz, dur, vol, attack: 0.004 });
  synthTone(out, t, { type: "sine", from: hz * overtone, dur: dur * 0.3, vol: vol * 0.25, attack: 0.002 });
}

function musicPluck(out, t, note, dur, vol) {
  synthTone(out, t, { type: "triangle", from: midiHz(note), dur, vol, attack: 0.006 });
  synthTone(out, t, { type: "sine", from: midiHz(note) * 2, dur: dur * 0.5, vol: vol * 0.3, attack: 0.004 });
}

function musicBass(out, t, note, dur, vol) {
  synthTone(out, t, { type: "triangle", from: midiHz(note), dur, vol, attack: 0.02 });
}

function musicChance(p) {
  return Math.random() < p;
}

// The main theme (title screen, quoted in the daytime music): a midi note or
// 0 for a rest, per eighth note.
const MUSIC_THEME = [
  78, 0, 0, 76, 74, 0, 0, 0,   81, 0, 0, 0, 78, 0, 0, 0,
  79, 0, 78, 0, 76, 0, 74, 0,  76, 0, 0, 0, 0, 0, 0, 0,
  78, 0, 0, 81, 83, 0, 0, 0,   86, 0, 85, 0, 81, 0, 0, 0,
  83, 0, 79, 0, 81, 0, 78, 0,  74, 0, 0, 0, 0, 0, 0, 0,
];

// chords: one per bar (or per `barsPerChord`), bass note first.
// step(out, t, s) runs on every eighth; s = { i: eighth within the bar, bar,
// chord, motif, len: seconds per eighth, wet: reverb input }.
const MUSIC_MOODS = {
  title: {
    bpm: 66, steps: 8, fadeIn: 3,
    chords: [[50, 57, 62, 66], [47, 54, 62, 66], [43, 55, 59, 62], [45, 57, 61, 64], [50, 57, 62, 66], [47, 54, 59, 66], [43, 55, 59, 62], [50, 57, 62, 66]],
    step(out, t, s) {
      if (s.i === 0) {
        musicPad(out, t, s.chord.slice(1), s.len * 8, 0.022, 700);
        musicBass(out, t, s.chord[0], s.len * 6, 0.16);
      }
      const note = MUSIC_THEME[(s.bar % 8) * 8 + s.i];
      if (note && s.bar % 16 < 8) {
        musicBell(out, t, note, 1.6, 0.11);
        musicBell(s.wet, t, note, 1.6, 0.1);
      } else if (s.bar % 16 >= 8 && s.i % 2 === 0) {
        musicPluck(out, t, s.chord[1 + (s.i / 2) % 3] + 12, 1.1, 0.06);
      }
    },
  },
  day: {
    bpm: 84, steps: 8, scale: [62, 64, 66, 69, 71, 74, 76, 78, 81],
    chords: [[50, 57, 62, 66], [49, 57, 61, 64], [47, 54, 59, 62], [43, 55, 59, 62], [50, 57, 62, 66], [43, 50, 59, 62], [40, 55, 59, 64], [45, 57, 61, 64]],
    motifDensity: 0.4, octave: 12,
    step(out, t, s) {
      if (s.i === 0) musicPad(out, t, s.chord.slice(1), s.len * 8, 0.015, 620);
      if (s.i === 0 || (s.i === 4 && s.bar % 2)) musicBass(out, t, s.chord[0], s.len * 3.4, 0.13);
      if (s.i % 2 === 1 && musicChance(0.55)) musicPluck(out, t, s.chord[1 + ((s.i >> 1) % 3)], 0.8, 0.045);
      const quoting = s.bar % 32 >= 24;
      const note = quoting ? MUSIC_THEME[(s.bar % 8) * 8 + s.i] : s.bar % 16 < 12 ? s.motif[s.i] : 0;
      if (note) {
        musicPluck(out, t, note, 1, 0.085);
        musicPluck(s.wet, t, note, 0.8, 0.06);
      }
      if (s.i === 0 && musicChance(0.12)) musicBirdCall(s.wet, t + Math.random() * 2);
    },
  },
  night: {
    bpm: 58, steps: 8, barsPerChord: 2, scale: [62, 65, 67, 69, 72, 74, 77, 79],
    chords: [[38, 53, 57, 64], [46, 53, 57, 62], [43, 55, 58, 65], [45, 55, 60, 64]],
    motifDensity: 0.22, octave: 12,
    step(out, t, s) {
      if (s.i === 0 && s.bar % 2 === 0) {
        musicPad(out, t, s.chord.slice(1), s.len * 16, 0.017, 480);
        musicBass(out, t, s.chord[0], s.len * 12, 0.17);
      }
      const note = s.motif[s.i];
      if (note && s.bar % 4 !== 3) {
        musicBell(out, t, note, 2.2, 0.05);
        musicBell(s.wet, t, note, 2.2, 0.1);
      }
      if (s.i % 4 === 0 && musicChance(0.22)) musicCricket(out, t + Math.random() * 0.5);
    },
  },
  cabin: {
    bpm: 76, steps: 6, scale: [65, 67, 69, 72, 74, 77, 79, 81],
    chords: [[41, 53, 57, 60], [38, 53, 57, 62], [46, 53, 58, 62], [48, 52, 55, 60], [41, 53, 57, 60], [45, 52, 57, 60], [46, 53, 58, 62], [48, 55, 58, 64]],
    motifDensity: 0.3, octave: 12,
    step(out, t, s) {
      if (s.i === 0) musicBass(out, t, s.chord[0], s.len * 5, 0.16);
      musicPluck(out, t, s.chord[[1, 2, 3, 2, 3, 2][s.i]] + (s.i === 2 ? 12 : 0), 0.9, s.i === 0 ? 0.075 : 0.05);
      const note = s.motif[s.i];
      if (note && s.bar % 8 >= 2) musicBell(s.wet, t, note, 1.4, 0.09, 4);
      if (musicChance(0.35)) synthNoise(out, t + Math.random() * s.len, { from: 1800 + Math.random() * 2600, q: 3, dur: 0.025, vol: 0.07 });
    },
  },
  crypt: {
    bpm: 50, steps: 8, barsPerChord: 2, scale: [60, 61, 63, 67, 68, 72, 73],
    chords: [[36, 48, 55, 60], [36, 49, 56, 61], [34, 46, 53, 61], [31, 47, 55, 62]],
    motifDensity: 0.16, octave: 0,
    step(out, t, s) {
      if (s.i === 0 && s.bar % 2 === 0) {
        musicPad(out, t, s.chord.slice(1), s.len * 17, 0.02, 320);
        synthTone(out, t, { type: "sine", from: midiHz(s.chord[0]), dur: s.len * 17, vol: 0.24, attack: 1.5, vibrato: 0.6, vibratoRate: 0.4 });
      }
      const note = s.motif[s.i];
      if (note) musicBell(s.wet, t, note, 2.8, 0.11, 2.76);
      if (musicChance(0.05)) synthTone(s.wet, t + Math.random() * 0.4, { type: "sine", from: 1500 + Math.random() * 500, to: 800, dur: 0.07, vol: 0.12 });
      if (s.i === 0 && musicChance(0.18)) synthNoise(s.wet, t, { filter: "lowpass", from: 220, to: 90, dur: 2.6, vol: 0.22, attack: 0.9 });
    },
  },
  boss: {
    bpm: 138, steps: 8, fadeIn: 0.7, fadeOut: 1.6, scale: [64, 67, 69, 70, 71, 74, 76, 79],
    chords: [[40, 52, 55, 59], [40, 52, 55, 60], [36, 52, 55, 60], [38, 50, 54, 57], [40, 52, 55, 59], [43, 50, 55, 59], [45, 52, 57, 60], [47, 51, 54, 59]],
    motifDensity: 0.55, octave: 0,
    step(out, t, s) {
      const root = s.chord[0];
      musicBass(out, t, root + [0, 0, 12, 0, 7, 0, 12, 10][s.i], s.len * 0.9, s.i % 4 === 0 ? 0.24 : 0.15);
      if (s.i === 0 || s.i === 3 || s.i === 6) synthTone(out, t, { type: "sine", from: 120, to: 42, dur: 0.18, vol: 0.4 });
      if (s.i === 4) synthNoise(out, t, { from: 1500, q: 0.7, dur: 0.12, vol: 0.16 });
      synthNoise(out, t, { filter: "highpass", from: 7000, dur: 0.03, vol: s.i % 2 ? 0.05 : 0.03 });
      if (s.i === 0) musicPad(out, t, s.chord.slice(1).map((n) => n + 12), s.len * 7, 0.02, 1300);
      const note = s.motif[s.i];
      if (note && s.bar % 8 >= 2) {
        synthTone(out, t, { type: "square", from: midiHz(note + 12), dur: s.len * 1.3, vol: 0.026, attack: 0.01 });
        musicPluck(s.wet, t, note + 12, 0.35, 0.05);
      }
      if (s.bar % 8 === 7 && s.i >= 4) synthTone(out, t, { from: 200 - s.i * 14, to: 70, dur: 0.16, vol: 0.28 });
    },
  },
};

function musicBirdCall(out, t) {
  const base = 2300 + Math.random() * 900;
  for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
    synthTone(out, t + i * 0.13, { type: "sine", from: base * (1 + Math.random() * 0.15), to: base * 0.82, dur: 0.09, vol: 0.05, attack: 0.02 });
  }
}

function musicCricket(out, t) {
  for (let i = 0; i < 3; i++) synthTone(out, t + i * 0.065, { type: "sine", from: 4100, dur: 0.045, vol: 0.012, attack: 0.012 });
}

// Notes wander stepwise through the mood's scale, leaning on chord tones on
// the strong beats so the result always sits on the harmony.
function makeMusicMotif(mood, chord) {
  const { scale } = mood;
  let at = Math.floor(scale.length / 2) + Math.floor(Math.random() * 3) - 1;
  const motif = [];
  for (let i = 0; i < mood.steps; i++) {
    if (!musicChance(i === 0 ? mood.motifDensity + 0.3 : mood.motifDensity)) {
      motif.push(0);
      continue;
    }
    at = uiClamp(at + Math.floor(Math.random() * 5) - 2, 0, scale.length - 1);
    if (i % 4 === 0) {
      const consonant = scale.map((n, idx) => idx).filter((idx) => chord.some((c) => (c - scale[idx]) % 12 === 0));
      if (consonant.length) at = consonant.reduce((best, idx) => (Math.abs(idx - at) < Math.abs(best - at) ? idx : best));
    }
    motif.push(scale[at] + mood.octave);
  }
  return motif;
}

const MUSIC_LOOKAHEAD_S = 0.35;
let musicTrack = null; // { id, level, wetLevel, nextAt, i, bar, motifs }

function setMusicMood(id) {
  if (!AudioSys.ac || (musicTrack && musicTrack.id === id)) return;
  const at = AudioSys.ac.currentTime;
  if (musicTrack) {
    const old = musicTrack;
    const fade = id === "boss" ? 0.6 : MUSIC_MOODS[old.id].fadeOut || 2.5;
    old.level.gain.cancelScheduledValues(at);
    old.level.gain.setValueAtTime(old.level.gain.value, at);
    old.level.gain.linearRampToValueAtTime(0, at + fade);
    setTimeout(() => {
      old.level.disconnect();
      old.wetLevel.disconnect();
    }, (fade + 1) * 1000);
    // The reverb send fades with it.
    old.wetLevel.gain.cancelScheduledValues(at);
    old.wetLevel.gain.setValueAtTime(old.wetLevel.gain.value, at);
    old.wetLevel.gain.linearRampToValueAtTime(0, at + fade);
  }
  if (!id) {
    musicTrack = null;
    return;
  }
  const fadeIn = MUSIC_MOODS[id].fadeIn || 2.5;
  const bus = (target) => {
    const g = AudioSys.ac.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(1, at + fadeIn);
    g.connect(target);
    return g;
  };
  musicTrack = { id, level: bus(AudioSys.musicBus), wetLevel: bus(AudioSys.reverb), nextAt: at + 0.15, i: 0, bar: 0, motifs: [] };
}

function scheduleMusic(until) {
  const tr = musicTrack;
  const mood = MUSIC_MOODS[tr.id];
  const len = 30 / mood.bpm;
  // After a stall (a throttled tab), carry on from now instead of rushing
  // out every note that was missed.
  if (tr.nextAt < AudioSys.ac.currentTime - 0.1) tr.nextAt = AudioSys.ac.currentTime + 0.05;
  while (tr.nextAt < until) {
    const chord = mood.chords[Math.floor(tr.bar / (mood.barsPerChord || 1)) % mood.chords.length];
    if (mood.scale && tr.i === 0 && tr.bar % 2 === 0) {
      // Bars go A B A B, A B A C - then a new A and B.
      if (tr.bar % 16 === 0) tr.motifs = [makeMusicMotif(mood, chord), makeMusicMotif(mood, chord)];
      if (tr.bar % 16 === 14) tr.motifs[1] = makeMusicMotif(mood, chord);
    }
    const motif = tr.motifs[tr.bar % 2] || [];
    mood.step(tr.level, tr.nextAt, { i: tr.i, bar: tr.bar, chord, motif, len, wet: tr.wetLevel });
    tr.nextAt += len;
    tr.i += 1;
    if (tr.i >= mood.steps) {
      tr.i = 0;
      tr.bar += 1;
    }
  }
}

const BOSS_MUSIC_HOLD_MS = 4000; // a boss losing sight of the player for a moment doesn't stop the music
let bossSeenAt = -1e9;

function pickMusicMood(state) {
  if (state.mode === "GAMEOVER") return null;
  if (["TITLE", "CLASS_SELECT", "INTRO", "VICTORY"].includes(state.mode)) return "title";
  if (activeBoss(state)) bossSeenAt = performance.now();
  if (performance.now() - bossSeenAt < BOSS_MUSIC_HOLD_MS && state.monsters.some(isBossMonster)) return "boss";
  const loc = currentLocation(state);
  if (loc.dark) return "crypt";
  if (loc.lit) return "cabin";
  return isNightTime(state.turnCount) ? "night" : "day";
}

// ---------------------------------------------------------------------------
// Sounds driven by what changed rather than by a call at the source: menu
// cursors, opening and closing panels, coins, pickups, and boss encounters.
// ---------------------------------------------------------------------------

const audioWatch = { state: null, mode: null, cursors: "", boss: null, looted: null, lootHeldBy: 0 };
const LOOT_COVERED_BY = ["forage", "catch", "craft", "break", "open", "eat", "drink"];

function watchForSounds(state) {
  const w = audioWatch;
  const cursors = [state.menuTab, state.menuCursor, state.menuFilterIndex, state.craftCursor, state.furnaceCursor, state.shop.cursor, state.shop.filterIndex, state.shop.mode].join();
  const boss = state.mode === "OVERWORLD" ? activeBoss(state) : w.boss;
  if (state === w.state) {
    const inPanel = state.mode === "MENU" || !!MODE_DEFS[state.mode];
    if (state.mode === "MENU" && w.mode === "OVERWORLD") playSound("open");
    else if (inPanel && state.mode === w.mode && cursors !== w.cursors) playSound("menu_move");
    if (boss && boss !== w.boss) playSound("boss_roar");
  }
  Object.assign(w, { state, mode: state.mode, cursors, boss });

  // Pickups wait a beat so the sound of the act itself (foraging, catching a
  // fish) can stand in for the plain "got something" blip.
  if (w.looted) {
    const { rare, at } = w.looted;
    if (performance.now() - at >= 40) {
      w.looted = null;
      if (rare) playSound("loot_rare");
      else if (!LOOT_COVERED_BY.some((id) => at - (soundLastAt[id] ?? -1e9) < 120)) playSound("loot");
    }
  }
}

GameEvents.on("goldGained", (state) => {
  if (state.mode !== "CLASS_SELECT") playSound("coin");
});
GameEvents.on("itemGained", (state, { item }) => {
  if (state.mode !== "OVERWORLD" && state.mode !== "CORPSE_LOOT") return;
  const rare = ["rare", "epic", "legendary"].includes(ITEMS[item].rarity);
  audioWatch.looted = { rare: rare || !!(audioWatch.looted && audioWatch.looted.rare), at: performance.now() };
});
GameEvents.on("questAccepted", () => playSound("quest_accept"));
GameEvents.on("questCompleted", () => playSound("quest_complete"));

// --- rain: two loops of the shared noise at different speeds, so neither is
// heard repeating. Indoors it is a murmur on the roof, underground nothing.
let rainVoice = null; // { gain, tone }

function updateRainSound(state) {
  const loc = currentLocation(state);
  const playing = !["TITLE", "CLASS_SELECT", "INTRO"].includes(state.mode) && !loc.dark && isRaining(state);
  if (!playing && !rainVoice) return;
  const ac = AudioSys.ac;
  if (!rainVoice) {
    const tone = ac.createBiquadFilter(), gain = ac.createGain();
    tone.type = "lowpass";
    gain.gain.value = 0;
    for (const rate of [0.83, 1.19]) {
      const src = ac.createBufferSource();
      src.buffer = AudioSys.noise;
      src.loop = true;
      src.playbackRate.value = rate;
      src.connect(tone);
      src.start();
    }
    tone.connect(gain).connect(AudioSys.sfxBus);
    rainVoice = { gain, tone };
  }
  const outside = isOutdoors(state), storm = weatherOf(state).kind === "storm";
  rainVoice.tone.frequency.setTargetAtTime(outside ? 3200 : 520, ac.currentTime, 0.2);
  rainVoice.gain.gain.setTargetAtTime(!playing ? 0 : (outside ? 0.055 : 0.07) * (storm ? 1.5 : 1), ac.currentTime, 0.8);
}

function audioFrame() {
  requestAnimationFrame(audioFrame);
  if (typeof state === "undefined") return; // main.js is still loading
  watchForSounds(state);
  if (!AudioSys.ac || AudioSys.failed || AudioSys.ac.state !== "running") return;
  try {
    setMusicMood(pickMusicMood(state));
    updateRainSound(state);
    if (musicTrack) scheduleMusic(AudioSys.ac.currentTime + MUSIC_LOOKAHEAD_S);
  } catch (e) {
    disableAudio(e);
  }
}
requestAnimationFrame(audioFrame);
