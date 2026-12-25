// A coin purse on the diner table. It shakes; tap it and the new skins jump out.
// The purse and the table are pictures rendered in 3D (see tools/diner/), all taken from the same spot.

import { play } from './audio.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.cos(t * 9) * Math.exp(-5.5 * t) * (1 - t));
const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const STAGE = { w: 1600, h: 900 };                  // the size of the table picture
const PURSE = { x: 448, y: 340, w: 704, h: 542 };   // where the purse pictures go in it
const FOOT = 440;                                   // the purse stands this far below the top of its picture
const STEP = 12;                                    // the purse moves in steps this many times a second, like a stop motion puppet

const load = (name) => Object.assign(new Image(), { src: `img/${name}.webp` });
const shown = (image) => image.complete && image.naturalWidth > 0;
const stage = load('purse-stage'), shadow = load('purse-shadow'), poses = [0, 1, 2].map((i) => load(`purse-${i}`));

let stop = null;

// found: [{kind, skin}]; tools: wear(kind, skin), wearing(kind, skin), picture(ctx, kind, skin)
export function openPurse(found, tools) {
  stop?.();
  const box = $('gift'), canvas = $('purse'), g = canvas.getContext('2d'), buttons = $('gift-buttons');
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1), wide = w > h;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  box.hidden = false;
  buttons.replaceChildren();
  $('purse-open').hidden = false;

  // The table fills the screen. Opened, the purse makes room: to the left on a wide screen, or below the skins.
  const k = Math.max(w / STAGE.w, h / STAGE.h), sx = (w - STAGE.w * k) / 2, sy = (h - STAGE.h * k) * 0.8;
  const px = w / 2, py = sy + (PURSE.y + FOOT) * k, aside = wide ? -w * 0.27 : 0;
  const n = found.length, room = wide ? { x: w * 0.7, w: w * 0.55 } : { x: w / 2, w: w - 24 };
  const pw = Math.min(150, room.w / n - 16, h * 0.42), ph = (pw * 60) / 84;
  const top = wide ? Math.max(14, (h - ph - 160) / 2) : h * 0.08;
  const spot = (i) => room.x + (i - (n - 1) / 2) * (pw + 16);

  const pictures = found.map(({ kind, skin }) => {
    if (kind === 'coin') return load(`coin-${skin.id}`);
    const c = document.createElement('canvas');
    c.width = 336; c.height = 240;
    const p = c.getContext('2d');
    p.scale(4, 4);
    tools.picture(p, kind, skin);
    return c;
  });
  const glitter = Array.from({ length: 24 }, () => ({ a: Math.random() * TAU, d: 0.5 + Math.random() * 0.6, at: Math.random(), s: 5 + Math.random() * 11 }));
  const start = performance.now();
  let opened = 0, frame = 0, rattled = -1;

  const close = () => { cancelAnimationFrame(frame); box.hidden = true; stop = null; };
  stop = close;

  function open() {
    if (opened) return;
    opened = performance.now();
    $('purse-open').hidden = true;
    play.open();
    const uses = [];
    const cards = found.map(({ kind, skin }, i) => {
      const card = document.createElement('div'), name = document.createElement('strong'), b = document.createElement('button');
      card.className = 'find';
      Object.assign(card.style, { left: `${spot(i)}px`, top: `${top + ph + 10}px` });
      name.textContent = skin.name;
      name.style.fontSize = `${Math.min(21, pw * 0.17)}px`;
      const mark = () => {
        const on = tools.wearing(kind, skin);
        b.setAttribute('aria-pressed', on);
        b.setAttribute('aria-label', `${on ? 'Using' : 'Use'} ${skin.name}`);
        b.textContent = on ? 'Using' : 'Use';
      };
      b.onclick = () => { tools.wear(kind, skin); uses.forEach((u) => u()); };
      uses.push(mark);
      mark();
      card.append(name, b);
      return card;
    });
    const done = document.createElement('button');
    done.className = 'main';
    done.textContent = 'Keep playing';
    done.onclick = close;
    Object.assign(done.style, { left: `${room.x}px`, top: `${wide ? top + ph + 104 : h - 74}px` });
    setTimeout(() => { if (stop === close) buttons.replaceChildren(...cards, done); }, 650);
  }
  $('purse-open').onclick = open;

  function sparkle(x, y, s, alpha) {
    if (alpha <= 0) return;
    g.save();
    g.translate(x, y);
    g.globalAlpha = alpha;
    g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, s);
    glow.addColorStop(0, '#fff3c4'); glow.addColorStop(0.18, '#ffc95c99'); glow.addColorStop(1, '#ff9a2e00');
    g.fillStyle = glow;
    g.fillRect(-s, -s, s * 2, s * 2);
    for (const [a, b] of [[s * 1.3, s * 0.07], [s * 0.07, s * 1.3]]) { g.beginPath(); g.ellipse(0, 0, a, b, 0, 0, TAU); g.fill(); }
    g.restore();
  }

  function backdrop(o) {
    g.fillStyle = '#0c0709'; g.fillRect(0, 0, w, h);
    if (shown(stage)) g.drawImage(stage, sx, sy, STAGE.w * k, STAGE.h * k);
    const dusk = g.createRadialGradient(px, py - 90 * k, 120 * k, px, py - 90 * k, Math.hypot(w, h) * 0.6);
    dusk.addColorStop(0, '#0c070900'); dusk.addColorStop(1, '#0c0709d8');
    g.fillStyle = dusk; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0c0709'; g.globalAlpha = 0.25 + 0.4 * smooth(o * 2.5); g.fillRect(0, 0, w, h); g.globalAlpha = 1;
  }

  (function tick(ms) {
    frame = requestAnimationFrame(tick);
    const t = Math.max(0, (ms ?? start) - start) / 1000, o = opened ? (performance.now() - opened) / 1000 : 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    backdrop(o);

    // Three quick shakes, a breath, and again.
    const held = Math.floor(t * STEP) / STEP, beat = held % 1.25, shaking = !opened && beat < 0.7 && !calm.matches;
    if (shaking && Math.floor(t / 1.25) !== rattled) { rattled = Math.floor(t / 1.25); play.rattle(); }
    const wobble = shaking ? (Math.floor(held * STEP) % 2 ? 1 : -1) * 0.075 * Math.sin((beat / 0.7) * Math.PI) : 0;
    const push = Math.floor(o * STEP) / STEP, squash = opened && push < 0.17 ? 0.93 : 1;
    const x = px + aside * smooth(o / 0.4), pose = poses[!opened || push < 0.08 ? 0 : push < 0.17 ? 1 : 2];
    if (shown(shadow)) g.drawImage(shadow, x + (PURSE.x - STAGE.w / 2) * k, sy + PURSE.y * k, PURSE.w * k, PURSE.h * k);
    if (shown(pose)) {
      g.save();
      g.translate(x, py);
      g.rotate(wobble);
      g.scale(2 - squash, squash);
      g.drawImage(pose, (PURSE.x - STAGE.w / 2) * k, -FOOT * k, PURSE.w * k, PURSE.h * k);
      g.restore();
    }
    const mouth = { x, y: py - 270 * k };
    if (opened) { // light from inside
      const r = 330 * k, glow = g.createRadialGradient(mouth.x, mouth.y, 0, mouth.x, mouth.y, r);
      glow.addColorStop(0, '#ffcf6b'); glow.addColorStop(0.3, '#ff9d3a66'); glow.addColorStop(1, '#ff8a1e00');
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55 * smooth(o * 4) * (0.9 + 0.1 * Math.sin(t * 7));
      g.fillStyle = glow; g.fillRect(mouth.x - r, mouth.y - r, r * 2, r * 2);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
    for (const s of glitter) {
      const life = (t * 0.7 + s.at) % 1, far = 330 * k * s.d * (opened ? 1 + 0.3 * smooth(o) : 1);
      sparkle(x + Math.cos(s.a) * far, py - 170 * k + Math.sin(s.a) * far * 0.75, s.s, Math.sin(life * Math.PI) * 0.9);
    }

    pictures.forEach((c, i) => {
      const u = (o - 0.17 - i * 0.12) / 0.7;
      if (!opened || u <= 0) return;
      const fly = smooth(u * 1.5), rise = spring(u), size = 0.25 + 0.75 * fly;
      const coin = c instanceof Image, cw = coin ? ph * 1.45 : pw, ch = coin ? cw * 0.9 : ph;
      if (coin && !shown(c)) return;
      g.save();
      g.translate(mouth.x + (spot(i) - mouth.x) * fly, mouth.y + (top + ph / 2 - mouth.y) * rise);
      g.rotate((1 - fly) * (i % 2 ? 2 : -2));
      g.scale(size, size);
      g.shadowColor = '#000b'; g.shadowBlur = 18 * dpr; g.shadowOffsetY = 7 * dpr;
      g.drawImage(c, -cw / 2, -ch / 2, cw, ch);
      g.restore();
    });
    if (!opened) {
      g.fillStyle = '#fff6e6';
      g.shadowColor = '#000c'; g.shadowBlur = 14 * dpr;
      g.font = `${Math.min(38, w * 0.08)}px Shrikhand, serif`;
      g.textAlign = 'center';
      g.fillText('Something new', px, sy + PURSE.y * k > 70 ? (sy + PURSE.y * k) * 0.72 : 48);
      g.shadowColor = 'transparent';
    }
  })();
}
