// Tideledger — all sound is synthesised with WebAudio. No audio files,
// no network: oscillators and filtered noise only.

let ctx = null;
let master = null;
let muted = false;
let ambientNodes = null;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startAmbient();
  return ctx;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type, vol, slideTo, delay) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || "sine";
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol || 0.15, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, filterFreq, delay, sweepTo) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(filterFreq || 900, t0);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  filter.Q.value = 0.8;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

// A soft loop of lapping water: looped noise through a slow LFO filter.
function startAmbient() {
  if (!ctx || ambientNodes) return;
  const len = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.96 + white * 0.04;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = 0.05;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.13;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.025;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filter).connect(gain).connect(master);
  src.start();
  lfo.start();
  ambientNodes = { src, lfo };
}

export const sfx = {
  cast()   { noiseBurst(0.45, 0.10, 500, 0, 2400); },
  splash() { noiseBurst(0.35, 0.16, 1100, 0, 350); tone(320, 0.18, "sine", 0.05, 140); },
  plip()   { tone(880, 0.09, "sine", 0.06, 520); },
  bite()   { tone(1320, 0.12, "triangle", 0.16); tone(1760, 0.16, "triangle", 0.14, null, 0.09); },
  hook()   { tone(520, 0.14, "square", 0.06, 980); noiseBurst(0.2, 0.12, 1600, 0, 600); },
  reel()   { tone(1900 + Math.random() * 500, 0.03, "square", 0.025); },
  strain() { tone(90, 0.25, "sawtooth", 0.05, 70); },
  snap()   { noiseBurst(0.18, 0.22, 3000, 0, 500); tone(1200, 0.3, "sine", 0.1, 200, 0.02); },
  escape() { tone(660, 0.4, "sine", 0.1, 330); },
  catchIt(rarity) {
    const base = 523 * Math.pow(1.122, rarity || 0);
    [0, 4, 7, 12].forEach((semi, i) =>
      tone(base * Math.pow(2, semi / 12), 0.34, "triangle", 0.14, null, i * 0.09));
    noiseBurst(0.5, 0.1, 900, 0.05, 300);
  },
  coin()   { tone(1568, 0.1, "square", 0.05); tone(2093, 0.22, "square", 0.05, null, 0.07); },
  buy()    { tone(784, 0.1, "triangle", 0.12); tone(1047, 0.18, "triangle", 0.12, null, 0.08); },
  deny()   { tone(220, 0.18, "square", 0.06, 180); },
  order()  { [659, 880, 1319].forEach((f, i) => tone(f, 0.3, "triangle", 0.13, null, i * 0.11)); },
  bell()   { tone(1047, 0.9, "sine", 0.08); tone(1568, 0.7, "sine", 0.04, null, 0.02); },
  gull()   { tone(1400, 0.28, "sine", 0.035, 900); },
};
