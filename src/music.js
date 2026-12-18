// Original medieval battle music, made with Web Audio only: war drums, low
// horns, a marching bass line and a distant choir. No files, no network.
//
// The mood follows "Valiant Warriors of our Lands" (RageSound, Tunetank,
// copyright free): a slow march in D minor, sixteen bars, with a heavy first
// half and a full second half. The melody and the rhythm here are original.

let ctx = null;
let master = null; // overall fade in and out
let bus = null; // every voice of the current run is wired here
let volume = 0.35;
let playing = false;
let timer = null;
let nextTime = 0;
let step = 0;
let noiseBuffer = null;

const BPM = 100;
const STEP = 60 / BPM / 4; // a sixteenth note
const STEPS_PER_BAR = 16;
const BARS = 16;
const LOOP_STEPS = STEPS_PER_BAR * BARS;
const MASTER_LEVEL = 0.4;

// Note frequencies (Hz) used by the melody and the choir.
const D2 = 73.42;
const F2 = 87.31;
const C2 = 65.41;
const Bb1 = 58.27;
const D3 = 146.83;
const E3 = 164.81;
const F3 = 174.61;
const G3 = 196;
const A3 = 220;
const Bb3 = 233.08;
const C4 = 261.63;
const D4 = 293.66;
const E4 = 329.63;
const F4 = 349.23;

const CHORDS = {
  Dm: { bass: D2, choir: [D3, F3, A3] },
  Bb: { bass: Bb1, choir: [116.54, D3, F3] },
  F: { bass: F2, choir: [130.81, F3, A3] },
  C: { bass: C2, choir: [130.81, E3, G3] },
};

// One chord per bar, sixteen bars.
const PROGRESSION = [
  'Dm', 'Dm', 'Bb', 'F',
  'Dm', 'Bb', 'C', 'Dm',
  'Dm', 'Bb', 'F', 'C',
  'Dm', 'Bb', 'C', 'Dm',
];

// Horn melody: [frequency, beats] for each bar.
const MELODY = [
  [[D3, 1], [F3, 1], [A3, 2]],
  [[A3, 1], [G3, 1], [F3, 2]],
  [[G3, 1], [A3, 1], [Bb3, 1], [A3, 1]],
  [[F3, 1], [E3, 1], [D3, 2]],
  [[D3, 1], [F3, 1], [A3, 1], [C4, 1]],
  [[Bb3, 1.5], [A3, 0.5], [G3, 2]],
  [[A3, 1], [C4, 1], [D4, 2]],
  [[C4, 1], [A3, 1], [D3, 2]],
  [[D4, 1.5], [C4, 0.5], [A3, 2]],
  [[Bb3, 1], [A3, 1], [G3, 2]],
  [[F3, 1], [A3, 1], [C4, 2]],
  [[C4, 1], [D4, 1], [E4, 2]],
  [[F4, 1.5], [E4, 0.5], [D4, 2]],
  [[D4, 1], [C4, 1], [Bb3, 2]],
  [[A3, 1], [G3, 1], [F3, 1], [E3, 1]],
  [[D3, 4]],
];

// Which sixteenth step each melody note starts on, per bar.
const MELODY_AT = MELODY.map((bar) => {
  const at = {};
  let sixteenth = 0;
  for (const [freq, beats] of bar) {
    const steps = Math.round(beats * 4);
    at[sixteenth] = { freq, steps };
    sixteenth += steps;
  }
  return at;
});

function ensure() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function getNoise() {
  if (!noiseBuffer) {
    const length = Math.floor(ctx.sampleRate * 0.6);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

/** Filtered noise burst: the skin of a drum or the tick of a harness. */
function noiseHit(when, freq, q, level, decay, type = 'lowpass') {
  const src = ctx.createBufferSource();
  src.buffer = getNoise();
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), when + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  src.connect(filter).connect(gain).connect(bus);
  src.start(when, Math.random() * 0.3);
  src.stop(when + decay + 0.03);
}

/** Deep war drum: a falling sine body with a short skin of noise. */
function warDrum(when, level, pitch = 90) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitch, when);
  osc.frequency.exponentialRampToValueAtTime(38, when + 0.22);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), when + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.5);
  osc.connect(gain).connect(bus);
  osc.start(when);
  osc.stop(when + 0.55);
  noiseHit(when, 190, 0.7, level * 0.4, 0.08);
}

/** Smaller tom that answers the war drum. */
function tom(when, level, pitch = 125) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(pitch, when);
  osc.frequency.exponentialRampToValueAtTime(64, when + 0.12);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), when + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.26);
  osc.connect(gain).connect(bus);
  osc.start(when);
  osc.stop(when + 0.3);
}

/** Brass horn, two detuned saws behind a warm filter. */
function horn(when, freq, beats, level) {
  const dur = Math.max(0.16, beats * STEP);
  const hold = Math.max(0.08, dur * 0.92);
  const end = when + hold;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 1.1;
  filter.frequency.setValueAtTime(460, when);
  filter.frequency.linearRampToValueAtTime(1250, when + Math.min(0.2, hold * 0.5));
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), when + 0.07);
  gain.gain.setValueAtTime(Math.max(0.0002, level), Math.max(when + 0.08, end - 0.05));
  gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.18);
  for (const detune of [-5, 6]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    osc.detune.value = detune;
    const body = ctx.createGain();
    body.gain.value = 0.5;
    osc.connect(body).connect(filter);
    osc.start(when);
    osc.stop(end + 0.22);
  }
  const under = ctx.createOscillator();
  under.type = 'triangle';
  under.frequency.value = freq / 2;
  const underGain = ctx.createGain();
  underGain.gain.value = 0.35;
  under.connect(underGain).connect(filter);
  under.start(when);
  under.stop(end + 0.22);
  filter.connect(gain).connect(bus);
}

/** Marching low strings: a short, pressed bass note. */
function bass(when, freq, dur, level) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 320;
  filter.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), when + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.1, dur));
  const saw = ctx.createOscillator();
  saw.type = 'sawtooth';
  saw.frequency.value = freq;
  const sawGain = ctx.createGain();
  sawGain.gain.value = 0.45;
  saw.connect(sawGain).connect(filter);
  const sub = ctx.createOscillator();
  sub.type = 'triangle';
  sub.frequency.value = freq;
  sub.connect(filter);
  filter.connect(gain).connect(bus);
  for (const osc of [saw, sub]) {
    osc.start(when);
    osc.stop(when + Math.max(0.1, dur) + 0.05);
  }
}

/** Distant choir: soft, slowly swelling voices, one chord per bar. */
function choir(when, freqs, dur, level) {
  const peak = level / (freqs.length * 2);
  for (const freq of freqs) {
    for (const detune of [-6, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(peak, when + 0.4);
      gain.gain.setValueAtTime(peak, when + Math.max(0.5, dur - 0.35));
      gain.gain.linearRampToValueAtTime(0.0001, when + dur);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      osc.connect(gain).connect(filter).connect(bus);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    }
  }
}

/** Write every note that starts on this sixteenth step. */
function scheduleStep(index, when) {
  const bar = Math.floor(index / STEPS_PER_BAR) % BARS;
  const s = index % STEPS_PER_BAR;
  const secondHalf = bar >= 8;
  const chord = CHORDS[PROGRESSION[bar]];

  // War drum: the heartbeat of the march.
  const main = { 0: 1, 6: 0.4, 8: 0.82, 11: 0.38, 14: 0.45 }[s] || (secondHalf && (s === 3 || s === 13) ? 0.3 : 0);
  if (main) warDrum(when, main * 0.6, s === 0 || s === 8 ? 92 : 84);
  // Little roll into the next section, at the end of bars 8 and 16.
  const fill = (bar === 7 || bar === 15) && s >= 12;
  if (fill) warDrum(when, 0.26 + (s - 12) * 0.07, 102);
  // Tom answer on beats two and four.
  if (s === 4 || s === 12) tom(when, secondHalf ? 0.3 : 0.22, s === 4 ? 130 : 116);
  // Harness tick on the eighths.
  if (s % 2 === 0) noiseHit(when, 5200, 1.2, s % 4 === 0 ? 0.05 : 0.08, 0.035, 'highpass');
  // Marching bass on every beat, with a push on the off-beat in the second half.
  if (s === 0 || s === 4 || s === 8 || s === 12) {
    bass(when, chord.bass, STEP * 3.4, secondHalf ? 0.5 : 0.4);
    if (secondHalf) bass(when + STEP * 2, chord.bass, STEP * 1.3, 0.24);
  }
  // Choir: enters softly in bars 5 to 8, full in the second half.
  if (s === 0) {
    const level = secondHalf ? 0.15 : bar >= 4 ? 0.09 : 0;
    if (level) choir(when, chord.choir, 4 * (60 / BPM) * 0.98, level);
  }
  // Horn melody.
  const note = MELODY_AT[bar][s];
  if (note) horn(when, note.freq, note.steps, secondHalf ? 0.5 : 0.42);
}

function scheduler() {
  if (!playing || !ctx) return;
  const now = ctx.currentTime;
  // Coming back from a paused tab: pick up from now instead of playing a burst.
  if (nextTime < now - 0.3) nextTime = now + 0.05;
  while (nextTime < now + 0.35) {
    scheduleStep(step, nextTime);
    step = (step + 1) % LOOP_STEPS;
    nextTime += STEP;
  }
  timer = setTimeout(scheduler, 80);
}

export const music = {
  get playing() {
    return playing;
  },

  setVolume(value) {
    volume = Math.max(0, Math.min(1, Number(value) || 0));
    if (master && playing) {
      master.gain.setTargetAtTime(volume * MASTER_LEVEL, ctx.currentTime, 0.25);
    }
  },

  start() {
    if (playing) {
      ensure(); // the clock may still be suspended until a gesture
      return true;
    }
    if (!ensure()) return false;
    const now = ctx.currentTime;
    bus = ctx.createGain();
    bus.connect(master);
    step = 0;
    nextTime = now + 0.15;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(0.0001, now);
    master.gain.setTargetAtTime(volume * MASTER_LEVEL, now, 0.9);
    playing = true;
    scheduler();
    return true;
  },

  stop() {
    if (!playing || !ctx) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0.0001, now, 0.25);
    clearTimeout(timer);
    timer = null;
    playing = false;
    const old = bus;
    bus = null;
    // Let the last notes fade out, then cut them off for good.
    setTimeout(() => {
      try {
        old.disconnect();
      } catch (error) {
        /* already gone */
      }
    }, 1400);
  },
};
