// Coins, tables and boards. Looks only: a skin never changes how anything moves.
// Each one: id, name, need ([stat, amount], or nothing for the first) and paint().
// `feel` is what a table or board is made of, for the wear laid over it in play (WEAR in art.js).
// Coins paint around (0,0) with radius R; tables and boards paint a w by h area from (0,0).

const TAU = Math.PI * 2;
const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function emblem(g, text, size, color, light) {
  g.font = `${size}px Shrikhand, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const m = g.measureText(text);
  const x = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
  const y = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  if (light) { g.fillStyle = light; g.fillText(text, x + 1, y + 1.2); }
  g.fillStyle = color;
  g.fillText(text, x, y);
}

const metal = (text, edge, ridge, face, line, dark, light) => (g, R) => {
  g.fillStyle = edge; circle(g, 0, 0, R); g.fill();
  g.strokeStyle = ridge; g.lineWidth = 1;
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * TAU, x = Math.cos(a), y = Math.sin(a);
    g.beginPath(); g.moveTo(x * R, y * R); g.lineTo(x * (R - 2.5), y * (R - 2.5)); g.stroke();
  }
  g.fillStyle = face; circle(g, 0, 0, R - 2.5); g.fill();
  g.strokeStyle = line; g.lineWidth = 1.5; circle(g, 0, 0, R * 0.74); g.stroke();
  g.fillStyle = line;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    circle(g, Math.cos(a) * R * 0.83, Math.sin(a) * R * 0.83, R * 0.028); g.fill();
  }
  emblem(g, text, R * 1.15, dark, light);
};

function pokerChip(g, R) {
  g.fillStyle = '#b3262a'; circle(g, 0, 0, R); g.fill();
  g.fillStyle = '#fff6e6';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    g.beginPath(); g.arc(0, 0, R, a - 0.2, a + 0.2); g.arc(0, 0, R * 0.74, a + 0.2, a - 0.2, true); g.fill();
  }
  g.fillStyle = '#fff6e6'; circle(g, 0, 0, R * 0.68); g.fill();
  g.fillStyle = '#b3262a'; circle(g, 0, 0, R * 0.6); g.fill();
  emblem(g, 'F', R * 0.85, '#fff6e6');
}

function bottleCap(g, R) {
  g.beginPath();
  for (let i = 0; i <= 168; i++) {
    const a = (i / 168) * TAU, q = R * (0.955 + 0.045 * Math.cos(a * 21));
    g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  g.fillStyle = '#10595f'; g.fill();
  g.fillStyle = '#1c8f8f'; circle(g, 0, 0, R * 0.84); g.fill();
  g.strokeStyle = '#fff6e6'; g.lineWidth = R * 0.06; circle(g, 0, 0, R * 0.7); g.stroke();
  emblem(g, 'F', R * 1.0, '#fff6e6');
}

function cookie(g, R) {
  const rnd = seeded(9);
  g.beginPath();
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * TAU, q = R * (0.97 + 0.025 * Math.sin(a * 7) * Math.cos(a * 3));
    g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  g.fillStyle = '#b9762f'; g.fill();
  g.fillStyle = '#d99a4e'; circle(g, 0, 0, R * 0.86); g.fill();
  g.fillStyle = '#c4843b';
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU, q = Math.sqrt(rnd()) * R * 0.8;
    circle(g, Math.cos(a) * q, Math.sin(a) * q, R * 0.05); g.fill();
  }
  for (const [x, y, r] of [[-0.35, -0.42, 0.15], [0.3, -0.5, 0.12], [0.05, -0.05, 0.17], [-0.55, 0.15, 0.12], [0.55, 0.05, 0.14], [-0.2, 0.52, 0.15], [0.35, 0.48, 0.13]]) {
    g.fillStyle = '#4b2411'; circle(g, x * R, y * R, r * R); g.fill();
    g.fillStyle = '#7d4526'; circle(g, (x - 0.04) * R, (y - 0.04) * R, r * R * 0.4); g.fill();
  }
}

// ---- tables

function boomerang(g, x, y, s, a) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(-s, s * 0.35);
  g.quadraticCurveTo(-s * 0.1, -s * 1.05, s, s * 0.35);
  g.quadraticCurveTo(s * 1.12, s * 0.62, s * 0.8, s * 0.5);
  g.quadraticCurveTo(0, -s * 0.1, -s * 0.8, s * 0.5);
  g.quadraticCurveTo(-s * 1.12, s * 0.62, -s, s * 0.35);
  g.closePath();
  g.stroke();
  g.restore();
}

function laminate(g, w, h) {
  g.fillStyle = '#a5dccb'; g.fillRect(0, 0, w, h);
  const rnd = seeded(11), step = 44;
  g.lineWidth = 1.6;
  for (let j = 0; j * step < h + step; j++) for (let i = 0; i * step < w + step; i++) {
    g.strokeStyle = ['#5fb5a4', '#e58b78', '#e0b04c', '#eefaf2'][Math.floor(rnd() * 4)];
    boomerang(g, (i + rnd() * 0.7) * step, (j + rnd() * 0.7) * step, 11 + rnd() * 6, rnd() * TAU);
  }
}

function gingham(g, w, h) {
  g.fillStyle = '#fbf3ea'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#d5473d70';
  const s = 22;
  for (let x = 0; x < w; x += s * 2) g.fillRect(x, 0, s, h);
  for (let y = 0; y < h; y += s * 2) g.fillRect(0, y, w, s);
}

function walnut(g, w, h) {
  const rnd = seeded(4), plank = 74;
  for (let y = 0, i = 0; y < h; y += plank, i++) {
    g.fillStyle = ['#8a5a36', '#7d4f2e', '#93623c'][i % 3]; g.fillRect(0, y, w, plank);
    g.save();
    g.beginPath(); g.rect(0, y, w, plank); g.clip();
    g.strokeStyle = '#57331a55';
    for (let k = 0; k < 11; k++) {
      const base = y + rnd() * plank, wave = 2 + rnd() * 5, len = 90 + rnd() * 160, at = rnd() * 9;
      g.lineWidth = 0.7 + rnd() * 1.6;
      g.beginPath();
      for (let x = 0; x <= w + 12; x += 12) g.lineTo(x, base + Math.sin(x / len + at) * wave);
      g.stroke();
    }
    g.restore();
    g.fillStyle = '#4a2a14'; g.fillRect(0, y, w, 1.5);
  }
}

function terrazzo(g, w, h) {
  g.fillStyle = '#f1c9bd'; g.fillRect(0, 0, w, h);
  const rnd = seeded(21), count = (w * h) / 620;
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h, r = 3 + rnd() ** 2 * 11, n = 5 + Math.floor(rnd() * 3), turn = rnd() * TAU;
    g.fillStyle = ['#fff6ee', '#b5525c', '#2f7f86', '#e0a13c', '#5a3340'][Math.floor(rnd() * 5)];
    g.beginPath();
    for (let k = 0; k < n; k++) { const a = turn + (k / n) * TAU, q = r * (0.65 + rnd() * 0.45); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.fill();
  }
}

function nightSky(g, w, h) {
  const s = g.createLinearGradient(0, 0, w, h);
  s.addColorStop(0, '#1b2358'); s.addColorStop(1, '#3a2a6b');
  g.fillStyle = s; g.fillRect(0, 0, w, h);
  const rnd = seeded(33), count = (w * h) / 1500;
  for (let i = 0; i < count; i++) {
    const x = rnd() * w, y = rnd() * h, big = rnd() > 0.86, r = big ? 5 + rnd() * 5 : 0.8 + rnd() * 1.3;
    g.fillStyle = big ? '#f4cf6a' : '#c9d2ff';
    if (!big) { circle(g, x, y, r); g.fill(); continue; }
    g.beginPath();
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU - Math.PI / 2, q = k % 2 ? r * 0.32 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.fill();
  }
}

// ---- boards

const framed = (paper, line) => (g, w, h) => {
  g.fillStyle = paper; g.fillRect(0, 0, w, h);
  g.strokeStyle = line;
  g.lineWidth = 4; g.strokeRect(9, 9, w - 18, h - 18);
  g.lineWidth = 1.2; g.strokeRect(15, 15, w - 30, h - 30);
};

function ticking(g, w, h) {
  g.fillStyle = '#fbf7ee'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#3b6ea8';
  for (let x = 8; x < w; x += 18) { g.fillRect(x, 0, 5, h); g.fillRect(x + 8, 0, 1.2, h); }
}

let lozenges;
function playingCard(g, w, h) {
  if (!lozenges) {
    lozenges = document.createElement('canvas');
    lozenges.width = lozenges.height = 32;
    const c = lozenges.getContext('2d');
    c.fillStyle = '#24407a'; c.fillRect(0, 0, 32, 32);
    c.strokeStyle = '#fff6e6'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(16, 0); c.lineTo(32, 16); c.lineTo(16, 32); c.lineTo(0, 16); c.closePath(); c.stroke();
    c.fillStyle = '#fff6e6'; circle(c, 16, 16, 3.5); c.fill();
  }
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, h);
  const p = g.createPattern(lozenges, 'repeat');
  p.setTransform(new DOMMatrix().scale(0.5));
  g.fillStyle = p; g.fillRect(10, 10, w - 20, h - 20);
}

function slate(g, w, h) {
  g.fillStyle = '#35424a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e9eee8'; g.lineWidth = 2; g.setLineDash([9, 7]);
  g.strokeRect(12, 12, w - 24, h - 24);
  g.setLineDash([]);
}

export const SKINS = {
  coin: {
    title: 'Coins',
    list: [
      { id: 'gold', name: 'Gold', shine: true, paint: metal('F', '#9c6a10', '#6d470a', '#eab23a', '#a87414', '#93620c', '#ffe49a') },
      { id: 'copper', name: 'Copper', shine: true, need: ['catches', 30], paint: metal('1', '#7d3a1c', '#4f2210', '#d27a4b', '#8c4322', '#7a3517', '#f7b990') },
      { id: 'silver', name: 'Silver', shine: true, need: ['score', 40], paint: metal('5', '#6f7c84', '#46525a', '#cfd8dc', '#7c8a92', '#5d6b73', '#ffffff') },
      { id: 'cap', name: 'Bottle cap', shine: true, need: ['stars', 8], paint: bottleCap },
      { id: 'chip', name: 'Poker chip', need: ['combo', 12], paint: pokerChip },
      { id: 'cookie', name: 'Cookie', need: ['score', 250], paint: cookie },
    ],
  },
  table: {
    title: 'Tables',
    list: [
      { id: 'mint', name: 'Diner', feel: 'hard', paint: laminate },
      { id: 'gingham', name: 'Gingham', feel: 'cloth', need: ['catches', 60], paint: gingham },
      { id: 'walnut', name: 'Walnut', feel: 'wood', need: ['score', 80], paint: walnut },
      { id: 'terrazzo', name: 'Terrazzo', feel: 'hard', need: ['stars', 16], paint: terrazzo },
      { id: 'night', name: 'Night sky', feel: 'cloth', need: ['score', 400], paint: nightSky },
    ],
  },
  board: {
    title: 'Boards',
    list: [
      { id: 'paper', name: 'Paper', feel: 'card', paint: framed('#fffaf0', '#d5473d') },
      { id: 'ticking', name: 'Stripes', feel: 'cloth', need: ['catches', 15], paint: ticking },
      { id: 'kraft', name: 'Kraft', feel: 'card', need: ['combo', 6], paint: framed('#c9a06b', '#4a2f17') },
      { id: 'card', name: 'Playing card', feel: 'card', need: ['score', 150], paint: playingCard },
      { id: 'slate', name: 'Slate', feel: 'hard', need: ['catches', 300], paint: slate },
    ],
  },
};

const HOW = {
  catches: (n) => `${n} catches in all`,
  score: (n) => `Score ${n} in a run`,
  combo: (n) => `Reach a x${n} combo`,
  stars: (n) => `${n} skill test coins`,
};

export const howTo = (skin) => HOW[skin.need[0]](skin.need[1]);
export const isOpen = (skin, stats) => !skin.need || (stats[skin.need[0]] || 0) >= skin.need[1];
export const find = (kind, id, stats) => {
  const list = SKINS[kind].list, skin = list.find((s) => s.id === id);
  return skin && isOpen(skin, stats) ? skin : list[0];
};
