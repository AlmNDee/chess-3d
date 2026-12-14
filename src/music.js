// A quiet ambient pad, synthesised with Web Audio: three detuned oscillators
// behind a low-pass filter, with a slow tremolo. No files, no network.

let ctx = null;
let master = null;
let voices = [];
let volume = 0.35;
let playing = false;

function ensure() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export const music = {
  get playing() {
    return playing;
  },

  setVolume(value) {
    volume = Math.max(0, Math.min(1, Number(value) || 0));
    if (master && playing) {
      master.gain.setTargetAtTime(volume * 0.1, ctx.currentTime, 0.4);
    }
  },

  start() {
    if (playing) {
      ensure(); // the context may still be suspended until a gesture
      return true;
    }
    if (!ensure()) return false;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.4;
    filter.connect(master);

    // A minor-ish drone: root, fifth, and a soft third an octave up.
    const freqs = [110, 164.81, 261.63];
    voices = freqs.map((freq, index) => {
      const osc = ctx.createOscillator();
      osc.type = index === 2 ? 'triangle' : 'sawtooth';
      osc.frequency.value = freq * (index === 1 ? 1.002 : 1);
      const gain = ctx.createGain();
      gain.gain.value = index === 2 ? 0.18 : 0.4;
      osc.connect(gain).connect(filter);
      osc.start(now);
      return { osc, gain };
    });

    // Slow swell, so the pad breathes instead of holding one level.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.25;
    lfo.connect(lfoGain).connect(master.gain);
    lfo.start(now);
    voices.push({ osc: lfo, gain: lfoGain });

    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(0.0001, now);
    master.gain.setTargetAtTime(volume * 0.1, now, 0.8);
    playing = true;
    return true;
  },

  stop() {
    if (!playing || !ctx) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0.0001, now, 0.3);
    const old = voices;
    voices = [];
    playing = false;
    setTimeout(() => {
      for (const voice of old) {
        try {
          voice.osc.stop();
          voice.osc.disconnect();
          voice.gain.disconnect();
        } catch (error) {
          /* already stopped */
        }
      }
    }, 900);
  },
};
