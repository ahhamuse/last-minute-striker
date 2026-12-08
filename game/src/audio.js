// Tiny WebAudio sounds, no assets: a kick thump, a referee whistle, a goal
// cheer arpeggio and a tackle thud. Silent until the player first interacts,
// as browsers require; M toggles mute.
export function createAudio() {
  let context = null;
  let muted = false;
  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = AudioContext ? new AudioContext() : null;
    } catch { context = null; }
    return context;
  }
  function tone(freq, at, dur, type = 'sine', gain = 0.08) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, ctx.currentTime + at);
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + dur);
  }
  function noise(at, dur, gain = 0.05) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    src.connect(amp).connect(ctx.destination);
    src.start(ctx.currentTime + at);
  }
  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    kick() { tone(120, 0, 0.12, 'square', 0.07); noise(0, 0.08, 0.04); },
    tackle() { tone(90, 0, 0.18, 'square', 0.06); },
    whistle(long) {
      tone(2100, 0, long ? 0.5 : 0.18, 'square', 0.04);
      tone(2300, 0.06, long ? 0.5 : 0.18, 'square', 0.03);
      if (long) { tone(2100, 0.6, 0.5, 'square', 0.04); tone(2300, 0.66, 0.5, 'square', 0.03); }
    },
    goal() {
      tone(523, 0, 0.14, 'triangle'); tone(659, 0.12, 0.14, 'triangle');
      tone(784, 0.24, 0.14, 'triangle'); tone(1047, 0.36, 0.34, 'triangle');
      noise(0, 0.9, 0.05);
    },
    save() { tone(180, 0, 0.15, 'square', 0.06); tone(140, 0.1, 0.2, 'square', 0.05); },
  };
}
