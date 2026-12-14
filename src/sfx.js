// Original work by DaGoatt (chess3d), 2026. Please do not copy.
// Small Web Audio sound kit: everything is synthesised, so there are no files
// to load. The context is created lazily on the first click (browser policy).

let ctx = null;
let master = null;
let noiseBuffer = null;
let muted = false;
let lastHover = 0;
let volume = 0.7;

// Optional recorded sounds. Drop a file at public/sounds/<name>.mp3 and it is
// used instead of the synthesised version; until then (or if it fails to load)
// the synth below stays in charge. Files are preloaded once, at import time.
const CLIPS = {
  check: '/sounds/check.mp3',
  start: '/sounds/START.mp3',
  go: '/sounds/GO.mp3',
};
const clips = new Map();

function prepareClip(url) {
  let entry = clips.get(url);
  if (entry) return entry;
  entry = { el: null, state: 'failed' };
  try {
    const el = new Audio();
    el.preload = 'auto';
    el.addEventListener('canplaythrough', () => {
      entry.state = 'ready';
    });
    el.addEventListener('error', () => {
      entry.state = 'failed';
    });
    el.src = url;
    entry.el = el;
    entry.state = 'loading';
  } catch (error) {
    entry.state = 'failed';
  }
  clips.set(url, entry);
  return entry;
}

function playClip(url, volume = 0.65, force = false) {
  const entry = clips.get(url) || prepareClip(url);
  if (!entry.el) return false;
  if (entry.state !== 'ready' && !force) return false;
  try {
    entry.el.currentTime = 0;
    entry.el.volume = volume;
    const played = entry.el.play();
    if (played && played.catch) played.catch(() => {});
    return true;
  } catch (error) {
    return false;
  }
}

for (const url of Object.values(CLIPS)) prepareClip(url);

/**
 * Spoken narration via the browser's own speech synthesis, so a voice says
 * "Check!" with no asset at all. Returns false when the browser has no voices
 * installed (the caller then falls back to the synth sting).
 */
function speak(text) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') return false;
  const voices = synth.getVoices ? synth.getVoices() : [];
  if (!voices.length) return false; // nothing installed: stay silent rather than mute the cue

  const english = voices.filter((v) => (v.lang || '').toLowerCase().startsWith('en'));
  const voice =
    english.find((v) => /(daniel|david|george|arthur|male|united kingdom)/i.test(v.name)) ||
    english.find((v) => /google uk english male/i.test(v.name)) ||
    english[0] ||
    null;

  try {
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice ? voice.lang : 'en-GB';
    utterance.rate = 0.86; // slower, heavier delivery
    utterance.pitch = 0.7; // darker, gothic tone
    utterance.volume = 0.95;
    synth.cancel();
    synth.speak(utterance);
    return true;
  } catch (error) {
    return false;
  }
}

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
    if (muted && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel(); // stop mid-sentence when muted
    }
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

  /** King is attacked: a recorded clip when provided, then a spoken "Check!", then a synth sting. */
  check() {
    if (muted) return;
    if (playClip(CLIPS.check)) return;
    if (speak('Check!')) return;
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(t, { freq: 660, type: 'square', gain: 0.075, decay: 0.12 });
    tone(t + 0.12, { freq: 990, type: 'square', gain: 0.07, decay: 0.18 });
  },

  /** A new game begins: the recorded call when it is there. */
  start() {
    if (muted) return;
    if (playClip(CLIPS.start, 0.9, true)) return;
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(t, { freq: 196, to: 392, type: 'triangle', gain: 0.16, decay: 0.5 });
    tone(t + 0.1, { freq: 523.25, type: 'triangle', gain: 0.12, decay: 0.5 });
  },

  /** Checkmate: the game is done. */
  go() {
    if (muted) return;
    if (playClip(CLIPS.go, 0.9, true)) return;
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
