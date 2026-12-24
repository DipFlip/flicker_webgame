// A coin purse that shakes and glitters. Tap it and the new skins jump out.

import { play } from './audio.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.cos(t * 9) * Math.exp(-5.5 * t) * (1 - t));
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let stop = null;

// found: [{kind, skin}]; tools: wear(kind, skin), wearing(kind, skin), picture(ctx, kind, skin)
export function openPurse(found, tools) {
  stop?.();
  const box = $('gift'), canvas = $('purse'), g = canvas.getContext('2d'), buttons = $('gift-buttons');
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  box.hidden = false;
  buttons.replaceChildren();
  $('purse-open').hidden = false;

  const size = Math.min(150, h * 0.36, w * 0.4), px = w / 2, py = h * 0.6;
  const pictures = found.map(({ kind, skin }) => {
    const c = document.createElement('canvas');
    c.width = 252; c.height = 180;
    const p = c.getContext('2d');
    p.scale(3, 3);
    tools.picture(p, kind, skin);
    return c;
  });
  const glitter = Array.from({ length: 26 }, () => ({ a: Math.random() * TAU, d: 0.6 + Math.random() * 0.75, at: Math.random(), s: 3 + Math.random() * 7 }));
  const start = performance.now();
  let opened = 0, frame = 0, rattled = -1;

  const close = () => { cancelAnimationFrame(frame); box.hidden = true; stop = null; };
  stop = close;

  function open() {
    if (opened) return;
    opened = performance.now();
    $('purse-open').hidden = true;
    play.open();
    const uses = found.map(({ kind, skin }) => {
      const b = document.createElement('button');
      b.textContent = `Use ${skin.name}`;
      b.onclick = () => { tools.wear(kind, skin); uses.forEach((u) => u.mark()); };
      b.mark = () => {
        const on = tools.wearing(kind, skin);
        b.setAttribute('aria-pressed', on);
        b.textContent = on ? `Using ${skin.name}` : `Use ${skin.name}`;
      };
      return b;
    });
    const done = document.createElement('button');
    done.className = 'main';
    done.textContent = 'Keep playing';
    done.onclick = close;
    setTimeout(() => { if (stop === close) buttons.replaceChildren(...uses, done); }, 450);
  }
  $('purse-open').onclick = open;

  function star(x, y, s, alpha) {
    g.globalAlpha = alpha;
    g.fillStyle = '#ffe08a';
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, q = i % 2 ? s * 0.28 : s; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.fill();
    g.globalAlpha = 1;
  }

  function purse(lid) {
    const r = size / 2;
    // body
    g.fillStyle = '#c8322b';
    g.beginPath();
    g.moveTo(-r * 0.72, -r * 0.35);
    g.bezierCurveTo(-r * 1.35, r * 0.25, -r * 1.05, r, 0, r);
    g.bezierCurveTo(r * 1.05, r, r * 1.35, r * 0.25, r * 0.72, -r * 0.35);
    g.closePath();
    g.fill();
    g.strokeStyle = '#8e1f1d'; g.lineWidth = r * 0.04; g.lineCap = 'round';
    for (const x of [-0.42, -0.15, 0.15, 0.42]) { g.beginPath(); g.moveTo(x * r, -r * 0.26); g.quadraticCurveTo(x * r * 1.5, r * 0.05, x * r * 1.45, r * 0.32); g.stroke(); }
    g.strokeStyle = '#ffffff45'; g.lineWidth = r * 0.09;
    g.beginPath(); g.arc(-r * 0.1, r * 0.2, r * 0.78, 2.5, 3.15); g.stroke();
    if (lid > 0) { // the dark inside, with light coming out
      g.fillStyle = '#4a0f12';
      g.beginPath(); g.ellipse(0, -r * 0.36, r * 0.72, r * 0.2 * lid, 0, 0, TAU); g.fill();
      g.fillStyle = '#ffe08a'; g.globalAlpha = 0.8 * lid;
      g.beginPath(); g.ellipse(0, -r * 0.34, r * 0.55, r * 0.12 * lid, 0, 0, TAU); g.fill();
      g.globalAlpha = 1;
    }
    // gold frame: the back half lifts, the front half drops
    g.strokeStyle = '#e0a92f'; g.lineWidth = r * 0.12;
    for (const [dir, ball] of [[-1, -0.09], [1, 0.09]]) {
      const lift = lid * 0.2 * dir * r;
      g.beginPath(); g.moveTo(-r * 0.74, -r * 0.36); g.quadraticCurveTo(0, -r * 0.62 + lift * 2.6, r * 0.74, -r * 0.36); g.stroke();
      g.fillStyle = '#f7cf62';
      g.beginPath(); g.arc(ball * r, -r * 0.6 + lift * 1.3, r * 0.12, 0, TAU); g.fill();
    }
  }

  (function tick(ms) {
    frame = requestAnimationFrame(tick);
    const t = Math.max(0, (ms ?? start) - start) / 1000, o = opened ? (performance.now() - opened) / 1000 : 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    if (opened) {
      g.save();
      g.translate(px, py - size * 0.2);
      g.rotate(o * 0.25);
      g.globalAlpha = Math.min(0.28, o);
      g.fillStyle = '#ffd36b';
      for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, -w * 0.09); g.lineTo(w, w * 0.09); g.fill(); }
      g.restore();
    }

    // Three quick shakes, a breath, and again.
    const beat = t % 1.1, shaking = !opened && beat < 0.6 && !calm.matches;
    if (shaking && Math.floor(t / 1.1) !== rattled) { rattled = Math.floor(t / 1.1); play.rattle(); }
    const wobble = shaking ? Math.sin(beat * 42) * 0.13 * Math.sin((beat / 0.6) * Math.PI) : 0;
    const enter = spring(t / 0.5), squash = opened ? 1 - Math.sin(Math.min(1, o / 0.25) * Math.PI) * 0.12 : 1;
    g.save();
    g.translate(px, py + size / 2);
    g.rotate(wobble);
    g.scale(enter * (2 - squash), enter * squash);
    g.translate(0, -size / 2);
    purse(opened ? Math.min(1, o / 0.2) : 0);
    g.restore();

    for (const s of glitter) {
      const life = (t * 0.9 + s.at) % 1, far = size * s.d * (opened ? 1 + Math.min(1.2, o * 2) : 1);
      star(px + Math.cos(s.a) * far, py + Math.sin(s.a) * far * 0.8, s.s * Math.sin(life * Math.PI), Math.sin(life * Math.PI));
    }

    const n = found.length, pw = Math.min(150, (w - 40) / n - 10, h * 0.42), ph = (pw * 60) / 84;
    pictures.forEach((c, i) => {
      const u = (o - 0.12 - i * 0.12) / 0.7;
      if (!opened || u <= 0) return;
      const k = spring(u), fly = Math.min(1, u * 1.6);
      const x = px + (i - (n - 1) / 2) * (pw + 12) * fly, y = py - size * 0.3 + (h * 0.24 - (py - size * 0.3)) * k;
      g.save();
      g.translate(x, y);
      g.rotate((1 - fly) * (i % 2 ? 2 : -2));
      g.scale(0.3 + 0.7 * fly, 0.3 + 0.7 * fly);
      g.drawImage(c, -pw / 2, -ph / 2, pw, ph);
      g.restore();
      g.globalAlpha = Math.max(0, Math.min(1, u * 2 - 1));
      g.fillStyle = '#fff6e6';
      g.font = `${Math.min(26, pw * 0.2)}px Shrikhand, serif`;
      g.textAlign = 'center';
      g.fillText(found[i].skin.name, x, y + ph / 2 + 28);
      g.globalAlpha = 1;
    });
    if (!opened) {
      g.fillStyle = '#fff6e6';
      g.font = '30px Shrikhand, serif';
      g.textAlign = 'center';
      g.fillText('Something new', px, py - size * 0.85);
    }
  })();
}
