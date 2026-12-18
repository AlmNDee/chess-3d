// Original work by DaGoatt (chess3d), 2026. Please do not copy.
// Small Web Audio sound kit: everything is synthesised, so there are no files
// to load. The context is created lazily on the first click (browser policy).

let ctx = null;
let master = null;
let noiseBuffer = null;
let muted = false;
let lastHover = 0;
let volume = 0.7;

// Recorded narration: the same three MP3 files for every device. They are
// loaded from the folder of the page (BASE_URL is './' on itch.io and '/' on the
// website), fetched at once, decoded into the same audio clock as the effects
// and played from memory. A phone therefore plays the same voice as a computer,
// and never falls back to a different text-to-speech voice.
const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const CLIPS = {
  check: `${BASE}sounds/check.mp3`,
  start: `${BASE}sounds/START.mp3`,
  go: `${BASE}sounds/GO.mp3`,
};
const clips = new Map();

function decodeAudio(bytes) {
  return new Promise((resolve, reject) => {
    if (!ctx) {
      reject(new Error('No audio clock'));
      return;
    }
    try {
      // Old Safari only knows the callback form; new browsers return a promise.
      const job = ctx.decodeAudioData(bytes, resolve, reject);
      if (job && typeof job.then === 'function') job.then(resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
}

function prepareClip(url) {
  let entry = clips.get(url);
  if (entry) return entry;
  entry = { state: 'loading', buffer: null, pending: 0 };
  clips.set(url, entry);
  if (!ensureContext()) {
    entry.state = 'failed';
    return entry;
  }
  fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`Clip missing: ${response.status}`);
      return response.arrayBuffer();
    })
    .then((bytes) => decodeAudio(bytes))
    .then((buffer) => {
      entry.buffer = buffer;
      entry.state = 'ready';
      const queued = entry.pending;
      entry.pending = 0;
      if (queued && !muted) playBuffer(entry, queued);
    })
    .catch(() => {
      entry.state = 'failed';
    });
  return entry;
}

/** Play a decoded clip through the live audio clock. */
function playBuffer(entry, gainValue = 0.9) {
  if (muted || !entry.buffer || !ensureContext()) return false;
  const start = () => {
    if (muted || !ctx) return;
    try {
      const source = ctx.createBufferSource();
      source.buffer = entry.buffer;
      const gain = ctx.createGain();
      gain.gain.value = gainValue;
      source.connect(gain).connect(master);
      source.start(0);
    } catch (error) {
      /* the audio clock is not ready yet */
    }
  };
  if (ctx.state === 'running') start();
  else ctx.resume().then(start).catch(() => {});
  return true;
}

/**
 * Play a recorded clip now, or the moment it finishes decoding (a slow phone
 * signal must not change the voice). Returns false only when the file itself
 * is missing, so the caller can use the synthesised sting instead.
 */
function playClip(url, gainValue = 0.9) {
  const entry = clips.get(url) || prepareClip(url);
  if (entry.state === 'failed') return false;
  if (entry.state !== 'ready') {
    entry.pending = gainValue;
    return true;
  }
  return playBuffer(entry, gainValue);
}

for (const url of Object.values(CLIPS)) prepareClip(url);

try {
  muted = window.localStorage.getItem('chess3d:muted') === '1';
} catch (error) {
  muted = false;
}

function ensureContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  if (!ctx) {
    ctx = new AudioCtor();
    master = ctx.createGain();
    master.gain.value = 0.5 * volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function getNoise() {
  if (!noiseBuffer) {
    const length = Math.floor(ctx.sampleRate * 0.5);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

/** Filtered noise burst — the woody "clack". */
function burst(when, { freq = 900, q = 1.4, gain = 0.3, decay = 0.1, type = 'bandpass' } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = getNoise();
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  src.connect(filter).connect(g).connect(master);
  src.start(when);
  src.stop(when + decay + 0.03);
}

/** Simple shaped tone, optionally gliding to another frequency. */
function tone(when, { freq = 440, to = null, type = 'sine', gain = 0.2, attack = 0.005, decay = 0.2 } = {}) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + attack + decay);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
  osc.connect(g).connect(master);
  osc.start(when);
  osc.stop(when + attack + decay + 0.03);
}

function ready() {
  if (muted) return false;
  return !!ensureContext();
}

/**
 * Play `fn` now, or as soon as the audio clock wakes. A phone keeps the clock
 * asleep until a tap, so the first tap of a session must wait for resume().
 */
function whenLive(fn) {
  if (muted) return;
  const c = ensureContext();
  if (!c) return;
  if (c.state === 'running') {
    fn();
    return;
  }
  c.resume()
    .then(() => {
      if (ctx === c && !muted) fn();
    })
    .catch(() => {});
}

export const sfx = {
  unlock() {
    const c = ensureContext();
    if (!c) return;
    // Some phones (notably iOS) only open the audio path for a source that
    // starts inside the gesture itself. Play one silent sample to open it.
    try {
      const src = c.createBufferSource();
      src.buffer = c.createBuffer(1, 1, c.sampleRate);
      src.connect(c.destination);
      src.start(0);
    } catch (error) {
      /* already open */
    }
    if (c.state === 'suspended') c.resume().catch(() => {});
  },

  get muted() {
    return muted;
  },

  /** True when the browser has let the audio clock run, so sounds can be heard. */
  get live() {
    return !muted && !!ctx && ctx.state === 'running';
  },

  /** 0..1, applied to every synthesised sound. */
  setVolume(value) {
    volume = Math.max(0, Math.min(1, Number(value) || 0));
    if (master) master.gain.value = 0.5 * volume;
  },

  setMuted(value) {
    muted = !!value;
    try {
      window.localStorage.setItem('chess3d:muted', muted ? '1' : '0');
    } catch (error) {
      /* storage may be unavailable */
    }
  },

  toggle() {
    this.setMuted(!muted);
    return muted;
  },

  /** Piece lifted and set down on a square. */
  move() {
    if (!ready()) return;
    const t = ctx.currentTime;
    burst(t, { freq: 1500, q: 0.9, gain: 0.17, decay: 0.06 });
    tone(t, { freq: 210, to: 130, gain: 0.13, decay: 0.08 });
  },

  /** Capture: crunch of wood plus a low body thump. */
  capture() {
    if (!ready()) return;
    const t = ctx.currentTime;
    burst(t, { freq: 620, q: 0.7, gain: 0.55, decay: 0.24 });
    burst(t, { freq: 2600, q: 1.1, gain: 0.24, decay: 0.11 });
    tone(t, { freq: 165, to: 52, gain: 0.36, decay: 0.3 });
    tone(t + 0.008, { freq: 880, to: 300, type: 'triangle', gain: 0.1, decay: 0.17 });
  },

  /** Castling: two quick hops of the rook and king. */
  castle() {
    if (!ready()) return;
    const t = ctx.currentTime;
    burst(t, { freq: 1300, q: 0.9, gain: 0.16, decay: 0.06 });
    burst(t + 0.09, { freq: 1050, q: 0.9, gain: 0.2, decay: 0.07 });
    tone(t + 0.09, { freq: 175, to: 120, gain: 0.14, decay: 0.09 });
  },

  /** Pawn becomes a piece. */
  promote() {
    if (!ready()) return;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone(t + i * 0.065, { freq, type: 'triangle', gain: 0.15, decay: 0.22 });
    });
  },

  /** Very soft tick when the pointer moves onto a key of the menu. */
  hover() {
    if (!ready()) return;
    const t = ctx.currentTime;
    if (t - lastHover < 0.04) return; // no machine-gun ticking when the pointer sweeps
    lastHover = t;
    burst(t, { freq: 3400, q: 2, gain: 0.05, decay: 0.03 });
    tone(t, { freq: 1240, to: 1660, gain: 0.04, decay: 0.05 });
  },

  /** Key pressed. `soft` is a finger tap, which gets a fuller, lower click. */
  press(soft = false) {
    whenLive(() => {
    const t = ctx.currentTime;
    if (soft) {
      // A phone speaker is small and thin high ticks vanish on it, so a finger
      // gets a lower, louder knock instead of a quieter version of the key tick.
      burst(t, { freq: 1500, q: 1.1, gain: 0.3, decay: 0.07 });
      burst(t + 0.012, { freq: 3000, q: 1.8, gain: 0.12, decay: 0.04 });
      tone(t, { freq: 430, to: 240, type: 'triangle', gain: 0.22, decay: 0.09 });
      return;
    }
    burst(t, { freq: 2100, q: 1.5, gain: 0.06, decay: 0.045 });
    tone(t, { freq: 520, to: 300, type: 'triangle', gain: 0.03, decay: 0.06 });
    });
  },

  /** Quiet tick for each of the last 10 seconds on the clock. */
  clockTick() {
    if (!ready()) return;
    const t = ctx.currentTime;
    burst(t, { freq: 2600, q: 2.4, gain: 0.05, decay: 0.028 });
    tone(t, { freq: 980, to: 1220, type: 'triangle', gain: 0.035, decay: 0.045 });
  },

  /** A player's time ran out: a soft two-note fall, lighter than the end sting. */
  flag() {
    if (!ready()) return;
    const t = ctx.currentTime;
    burst(t, { freq: 700, q: 0.9, gain: 0.12, decay: 0.12 });
    tone(t, { freq: 330, to: 300, type: 'triangle', gain: 0.09, decay: 0.28 });
    tone(t + 0.16, { freq: 247, to: 220, type: 'triangle', gain: 0.075, decay: 0.34 });
  },

  /** Select a piece. */
  select() {
    whenLive(() => {
      const t = ctx.currentTime;
      burst(t, { freq: 2500, q: 1.6, gain: 0.07, decay: 0.035 });
    });
  },

  /** King is attacked: the recorded "Check!" call, or a synth sting if the file is missing. */
  check() {
    if (muted) return;
    if (playClip(CLIPS.check, 0.9)) return;
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(t, { freq: 660, type: 'square', gain: 0.075, decay: 0.12 });
    tone(t + 0.12, { freq: 990, type: 'square', gain: 0.07, decay: 0.18 });
  },

  /** A new game begins: the recorded call when it is there. */
  start() {
    if (muted) return;
    if (playClip(CLIPS.start, 0.95)) return;
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(t, { freq: 196, to: 392, type: 'triangle', gain: 0.16, decay: 0.5 });
    tone(t + 0.1, { freq: 523.25, type: 'triangle', gain: 0.12, decay: 0.5 });
  },

  /** Checkmate: the game is done. */
  go() {
    if (muted) return;
    if (playClip(CLIPS.go, 0.95)) return;
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(t, { freq: 130.8, to: 98, gain: 0.2, decay: 0.9 });
    tone(t, { freq: 261.6, type: 'triangle', gain: 0.12, decay: 0.8 });
  },

  /** Game finished. `won` true when somebody delivered mate. */
  end(won) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const notes = won ? [392, 523.25, 659.25] : [440, 415.3, 392];
    notes.forEach((freq, i) => {
      tone(t + i * 0.14, { freq, type: 'triangle', gain: 0.16, decay: 0.42 });
      tone(t + i * 0.14, { freq: freq / 2, gain: 0.1, decay: 0.42 });
    });
  },
};
