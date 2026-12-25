// Every sound is synthesised, so there is nothing to download.

let ctx, out, noise, slideGain, slideFilter;
let muted = false;

export function setMuted(m) {
  muted = m;
  if (out) out.gain.value = m ? 0 : 0.8;
}

// Browsers only allow sound after a touch; safe to call on every one.
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.8;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    slideFilter = ctx.createBiquadFilter();
    slideFilter.type = 'bandpass';
    slideFilter.Q.value = 0.9;
    const soft = ctx.createBiquadFilter(); // takes the hiss off, leaving a low murmur of coin on table
    soft.type = 'lowpass';
    soft.frequency.value = 750;
    slideGain = ctx.createGain();
    slideGain.gain.value = 0;
    src.connect(slideFilter).connect(soft).connect(slideGain).connect(out);
    src.start();
  }
  if (ctx.state !== 'running') ctx.resume();
}

const ready = () => ctx && ctx.state === 'running' && !muted;

function tone(freq, gain, decay, at = 0, to = freq) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(freq, t);
  if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + decay);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + decay);
}

function burst(freq, gain, decay, at = 0, q = 1) {
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.5, decay);
}

const ping = (base, gain, decay, at = 0) =>
  [[1, 1], [1.52, 0.5], [2.76, 0.45], [4.1, 0.2]].forEach(([r, a]) => tone(base * r, gain * a, decay / Math.sqrt(r), at));

// What each coin sounds like when something hits it: pitch, loudness, how long it may ring, and when.
const VOICES = {
  gold: ping,
  copper(f, g, d, at = 0) { ping(f * 0.7, g, d * 0.6, at); tone(f * 0.21, g * 0.5, 0.05, at); }, // duller and shorter
  silver(f, g, d, at = 0) { [[1, 1], [2, 0.3], [3.01, 0.1]].forEach(([r, a]) => tone(f * 0.86 * r, g * a, (d * 1.8) / r, at)); }, // a small clear bell
  cap(f, g, d, at = 0) { // thin tin, with a second tick as it rocks
    for (const [k, t] of [[1, 0], [0.5, 0.034]]) { [[0.5, 1], [0.69, 0.7], [1.12, 0.4]].forEach(([r, a]) => tone(f * r, g * a * k, 0.045, at + t)); burst(2400, g * k * 0.8, 0.014, at + t); }
  },
  chip(f, g, d, at = 0) { tone(f * 0.34, g * 1.5, 0.04, at, f * 0.27); tone(f * 0.56, g * 0.7, 0.028, at); burst(1300, g * 1.6, 0.02, at); }, // a clay clack
  cookie(f, g, d, at = 0) { // a soft thud and a few crumbs
    tone(170, g * 2, 0.08, at, 90);
    for (let i = 0; i < 4; i++) burst(600 + Math.random() * 900, g * (1.8 - i * 0.35), 0.016, at + i * 0.014 + Math.random() * 0.01);
  },
};
// How much a rail or a cup rings when this coin hits it, how loud it slides, and how it lands on the floor.
const FEEL = {
  gold: { ring: 1, slide: 1, bounces: 9, gap: 0.19 },
  copper: { ring: 0.8, slide: 1, bounces: 8, gap: 0.18 },
  silver: { ring: 0.8, slide: 0.9, bounces: 10, gap: 0.19 },
  cap: { ring: 0.45, slide: 0.8, bounces: 8, gap: 0.15 },
  chip: { ring: 0.4, slide: 0.9, bounces: 6, gap: 0.15 },
  cookie: { ring: 0.15, slide: 0.6, bounces: 2, gap: 0.12 },
};
let coin = 'gold';
const voice = (...a) => VOICES[coin](...a);
const extra = (...a) => { if (coin !== 'gold') voice(...a); }; // on top of sounds that already suit gold

// Which coin is in play, by its skin's id.
export const setCoin = (id) => { coin = VOICES[id] ? id : 'gold'; };

export const play = {
  slide(speed) {
    if (!ctx) return;
    const v = Math.min(1, speed / 1500), t = ctx.currentTime;
    slideGain.gain.setTargetAtTime(v * 0.2 * FEEL[coin].slide, t, 0.05);
    slideFilter.frequency.setTargetAtTime(260 + v * 300, t, 0.05);
  },
  press() { if (ready()) { burst(900, 0.15, 0.03); extra(1900, 0.02, 0.05); } },
  sample() { if (ready()) { voice(2300, 0.13, 0.3); voice(2300, 0.05, 0.2, 0.13); } }, // when it's picked
  flick(speed) { if (ready()) { burst(2600, 0.1 + speed / 9000, 0.05); voice(2300, coin === 'gold' ? 0.03 : 0.05, 0.12); } },
  catch(quality, streak) {
    if (!ready()) return;
    tone(190, 0.5, 0.09, 0, 80);
    burst(1400, 0.35 * (0.4 + 0.6 * FEEL[coin].ring), 0.035);
    extra(2000, 0.06, 0.1);
    if (quality === 'perfect') {
      // Climbs one octave with the streak, then rocks between the top notes instead of getting shrill.
      const scale = [0, 2, 4, 7, 9, 12], i = streak - 1;
      const step = i < scale.length ? scale[i] : [9, 7, 9, 12][(i - scale.length) % 4];
      const note = 523 * 2 ** (step / 12);
      tone(note, 0.17, 0.4, 0.02);
      tone(note * 2, 0.05, 0.22, 0.02);
      tone(note * 3, 0.015, 0.1, 0.02);
    }
  },
  clink(kind, hit) {
    if (!ready()) return;
    const g = Math.min(0.3, 0.05 + hit / 3000);
    const ring = g * FEEL[coin].ring;
    if (kind === 'coin') voice(2700, g, 0.35);
    else if (kind === 'rim') { tone(240, g * 1.2, 0.06, 0, 140); voice(1300, g * 0.3, 0.1); }
    else if (kind === 'rail') { ping(1500, ring, 0.25); extra(2000, g * 0.5, 0.12); }
    else if (kind === 'straw') { tone(420, g, 0.07, 0, 260); burst(1200, g * 0.8, 0.03); extra(1700, g * 0.35, 0.06); }
    else { ping(1850, ring, 0.16); burst(3000, ring, 0.02); extra(2100, g * 0.6, 0.12); }
  },
  floor() {
    if (!ready()) return;
    const { bounces, gap: first } = FEEL[coin];
    let t = 0.3, gap = first;
    for (let i = 0; i < bounces; i++) { voice(2050 + (i % 2) * 140, 0.13 * 0.8 ** i, 0.2, t); t += gap; gap *= 0.74; }
    if (coin === 'cookie') for (let i = 0; i < 12; i++) burst(500 + Math.random() * 900, 0.22 * 0.88 ** i, 0.02, 0.32 + i * 0.03 + Math.random() * 0.02); // it crumbles
  },
  crack() { if (ready()) { burst(2200, 0.35, 0.05); burst(1300, 0.2, 0.08, 0.03); } },
  shatter() { if (ready()) { burst(1800, 0.5, 0.16); for (let i = 0; i < 6; i++) ping(1100 + Math.random() * 900, 0.05, 0.18, 0.02 + i * 0.035); } },
  splash() { if (ready()) { burst(500, 0.5, 0.18, 0, 0.7); burst(1500, 0.2, 0.12, 0.05); tone(300, 0.2, 0.15, 0.02, 110); } },
  foul() { if (ready()) tone(220, 0.22, 0.22, 0, 130); },
  rattle() { if (ready()) for (let i = 0; i < 5; i++) ping(1500 + Math.random() * 900, 0.035, 0.12, i * 0.06 + Math.random() * 0.03); },
  open() { if (ready()) { burst(900, 0.25, 0.05); [0, 4, 7, 12].forEach((s, i) => { tone(523 * 2 ** (s / 12), 0.12, 0.6, 0.08 + i * 0.07); }); } },
  win() { if (ready()) [0, 4, 7, 12].forEach((s, i) => ping(784 * 2 ** (s / 12), 0.13, 0.7, i * 0.09)); },
};

// Android only; Safari on iPhone has no vibration for web pages.
export const buzz = (ms) => { if (!muted && navigator.vibrate) navigator.vibrate(ms); };
