// Everything on the table is drawn here. Things that don't move are drawn once into bitmaps.

const TAU = Math.PI * 2;
const INK = '#17393b';

function bitmap(w, h, dpr, draw) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * dpr));
  c.height = Math.max(1, Math.ceil(h * dpr));
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  draw(g);
  return c;
}

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };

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

// Floor and table. `box` is the table rectangle on screen.
export function drawRoom(vw, vh, dpr, box, rails) {
  return bitmap(vw, vh, dpr, (g) => {
    const tile = 46;
    for (let y = 0; y * tile < vh; y++) for (let x = 0; x * tile < vw; x++) {
      g.fillStyle = (x + y) % 2 ? '#2a1518' : '#351b1e';
      g.fillRect(x * tile, y * tile, tile, tile);
    }
    const { x, y, w, h } = box, edge = 7;
    g.save();
    g.shadowColor = '#000a';
    g.shadowBlur = 22 * dpr;
    g.shadowOffsetY = 10 * dpr;
    const chrome = g.createLinearGradient(0, y - edge, 0, y + h + edge);
    ['#f7fafa', '#8fa3a6', '#e8eff0', '#6d8084', '#cfd9db'].forEach((c, i) => chrome.addColorStop(i / 4, c));
    g.fillStyle = chrome;
    g.beginPath(); g.roundRect(x - edge, y - edge, w + edge * 2, h + edge * 2, 18); g.fill();
    g.restore();

    g.save();
    g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip();
    g.fillStyle = '#a5dccb';
    g.fillRect(x, y, w, h);
    const rnd = seeded(11), step = 44;
    g.lineWidth = 1.6;
    for (let j = 0; j * step < h + step; j++) for (let i = 0; i * step < w + step; i++) {
      g.strokeStyle = ['#5fb5a4', '#e58b78', '#e0b04c', '#eefaf2'][Math.floor(rnd() * 4)];
      boomerang(g, x + (i + rnd() * 0.7) * step, y + (j + rnd() * 0.7) * step, 11 + rnd() * 6, rnd() * TAU);
    }
    if (rails) for (const ry of [y, y + h - 7]) {
      const r = g.createLinearGradient(0, ry, 0, ry + 7);
      r.addColorStop(0, '#fff'); r.addColorStop(0.5, '#75898d'); r.addColorStop(1, '#dfe8e9');
      g.fillStyle = r;
      g.fillRect(x, ry, w, 7);
    }
    g.restore();
  });
}

// `m` is a mat's rectangle {x0, x1, y0, y1}.
export function drawMat(g, m) {
  const x = m.x0 + 6, y = m.y0 + 6, w = m.x1 - m.x0 - 12, h = m.y1 - m.y0 - 12;
  const sheet = (dy, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y + dy, w, h, 5); g.fill(); };
  sheet(3, '#17393b38');
  sheet(0, '#fffaf0');
  g.strokeStyle = '#d5473d';
  g.lineWidth = 4;
  g.strokeRect(x + 9, y + 9, w - 18, h - 18);
  g.lineWidth = 1.2;
  g.strokeRect(x + 15, y + 15, w - 30, h - 30);
}

export function makeCoin(R, dpr) {
  const size = R * 2 + 4, mid = size / 2;
  const face = bitmap(size, size, dpr, (g) => {
    g.translate(mid, mid);
    g.fillStyle = '#9c6a10';
    circle(g, 0, 0, R); g.fill();
    g.strokeStyle = '#6d470a';
    g.lineWidth = 1;
    for (let i = 0; i < 56; i++) {
      const a = (i / 56) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(a) * R, Math.sin(a) * R);
      g.lineTo(Math.cos(a) * (R - 2.5), Math.sin(a) * (R - 2.5));
      g.stroke();
    }
    g.fillStyle = '#eab23a';
    circle(g, 0, 0, R - 2.5); g.fill();
    g.strokeStyle = '#a87414';
    g.lineWidth = 1.5;
    circle(g, 0, 0, R * 0.74); g.stroke();
    g.fillStyle = '#a87414';
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      circle(g, Math.cos(a) * R * 0.83, Math.sin(a) * R * 0.83, R * 0.028); g.fill();
    }
    // A letter this bold still reads while the coin turns.
    g.font = `${R * 1.15}px Shrikhand, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const m = g.measureText('F');
    const tx = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
    const ty = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    g.fillStyle = '#ffe49a'; g.fillText('F', tx + 1, ty + 1.2);
    g.fillStyle = '#93620c'; g.fillText('F', tx, ty);
  });
  // The light stays put while the coin turns under it.
  const shine = bitmap(size, size, dpr, (g) => {
    g.translate(mid, mid);
    circle(g, 0, 0, R - 1); g.clip();
    const s = g.createLinearGradient(-R, -R, R, R);
    s.addColorStop(0, '#fff8'); s.addColorStop(0.32, '#fff2'); s.addColorStop(0.44, '#fff9');
    s.addColorStop(0.54, '#fff0'); s.addColorStop(1, '#5a340055');
    g.fillStyle = s;
    g.fillRect(-R, -R, R * 2, R * 2);
  });
  const shadow = bitmap(R * 3, R * 3, dpr, (g) => {
    const s = g.createRadialGradient(R * 1.5, R * 1.5, R * 0.7, R * 1.5, R * 1.5, R * 1.35);
    s.addColorStop(0, '#0b282999'); s.addColorStop(1, '#0b282900');
    g.fillStyle = s;
    g.fillRect(0, 0, R * 3, R * 3);
  });
  return { face, shine, shadow, size, R };
}

export function drawCoin(g, art, c, lift = 0, scale = 1, alpha = 1) {
  const s = art.size * scale, sh = art.R * 3 * scale;
  g.globalAlpha = alpha;
  g.drawImage(art.shadow, c.x - sh / 2 + lift * 0.4, c.y - sh / 2 + 3 + lift, sh, sh);
  g.save();
  g.translate(c.x, c.y);
  g.save();
  g.rotate(c.angle);
  g.drawImage(art.face, -s / 2, -s / 2, s, s);
  g.restore();
  g.drawImage(art.shine, -s / 2, -s / 2, s, s);
  g.restore();
  g.globalAlpha = 1;
}

export function drawCoaster(g, t, pop) {
  const r = t.r * pop;
  g.fillStyle = '#17393b30'; circle(g, t.x + 1, t.y + 3, r); g.fill();
  g.fillStyle = '#2f8f86'; circle(g, t.x, t.y, r); g.fill();
  g.fillStyle = '#fff6e6'; circle(g, t.x, t.y, r * 0.86); g.fill();
  g.strokeStyle = '#2f8f86'; g.lineWidth = 3;
  circle(g, t.x, t.y, r * 0.6); g.stroke();
  g.fillStyle = '#2f8f86'; circle(g, t.x, t.y, r * 0.3); g.fill();
}

export function drawPatch(g, p) {
  g.save();
  g.translate(p.x, p.y);
  const blob = (r) => {
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU, q = r * (1 + 0.05 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 5));
      g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
    g.closePath();
  };
  g.fillStyle = '#5b2f16d8'; blob(p.r); g.fill();
  g.strokeStyle = '#3d1d0bcc'; g.lineWidth = 2.5; g.stroke();
  g.strokeStyle = '#ffffff70'; g.lineWidth = 4; g.lineCap = 'round';
  g.beginPath(); g.arc(0, 0, p.r * 0.78, 3.5, 4.4); g.stroke();
  g.restore();
}

export function drawObstacle(g, o, pop) {
  const r = o.r * pop;
  g.save();
  g.translate(o.x, o.y);
  g.fillStyle = '#0b282950'; circle(g, 3, 7, r); g.fill();
  if (o.kind === 'salt' || o.kind === 'pepper') {
    const m = g.createLinearGradient(-r, -r, r, r);
    m.addColorStop(0, '#fff'); m.addColorStop(0.5, '#a9b8bb'); m.addColorStop(1, '#5f7276');
    g.fillStyle = m; circle(g, 0, 0, r); g.fill();
    g.fillStyle = o.kind === 'salt' ? '#fdfdf8' : '#2b2b2e'; circle(g, 0, 0, r * 0.74); g.fill();
    g.fillStyle = o.kind === 'salt' ? '#4a585b' : '#c9d2d4';
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * TAU, q = i === 6 ? 0 : r * 0.42;
      circle(g, Math.cos(a) * q, Math.sin(a) * q, Math.max(1.4, r * 0.085)); g.fill();
    }
  } else {
    g.fillStyle = '#fffaf0'; circle(g, 0, 0, r); g.fill();
    g.strokeStyle = '#d5473d'; g.lineWidth = Math.max(2, r * 0.07); circle(g, 0, 0, r * 0.88); g.stroke();
    g.strokeStyle = '#17393b30'; g.lineWidth = 1.5; circle(g, 0, 0, r - 0.75); g.stroke();
    if (o.kind === 'saucer') {
      g.fillStyle = '#ece3d2'; circle(g, 0, 0, r * 0.5); g.fill();
      g.strokeStyle = '#17393b25'; g.stroke();
    } else {
      const k = r * 0.62;
      g.lineCap = 'round';
      for (const [color, width] of [['#17393b45', r * 0.2 + 3], ['#fff', r * 0.2]]) {
        g.strokeStyle = color; g.lineWidth = width;
        g.beginPath(); g.moveTo(k * 0.6, -k * 0.6); g.lineTo(k * 0.98, -k * 0.98); g.stroke();
      }
      g.fillStyle = '#17393b35'; circle(g, 1.5, 3, k); g.fill();
      g.fillStyle = '#fff'; circle(g, 0, 0, k); g.fill();
      const cf = g.createRadialGradient(-k * 0.2, -k * 0.2, 0, 0, 0, k * 0.84);
      cf.addColorStop(0, '#8a5128'); cf.addColorStop(1, '#4a240f');
      g.fillStyle = cf; circle(g, 0, 0, k * 0.84); g.fill();
      g.strokeStyle = '#ffffff60'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, k * 0.66, 3.4, 4.5); g.stroke();
    }
  }
  g.restore();
}

export function drawNapkin(g, x, w, h, pop) {
  const y = h * 0.02, hh = h * 0.96;
  g.save();
  g.globalAlpha = Math.min(1, pop);
  g.fillStyle = '#17393b40'; g.fillRect(x + 3, y + 5, w, hh);
  g.fillStyle = '#fbf6ec'; g.fillRect(x, y, w, hh);
  g.strokeStyle = '#d5473d'; g.lineWidth = 3; g.strokeRect(x + 9, y + 9, w - 18, hh - 18);
  for (const [a, b, c, d] of [[x + w / 2, y, x + w / 2, y + hh], [x, y + hh / 2, x + w, y + hh / 2]]) {
    g.strokeStyle = '#17393b1c'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke();
  }
  g.restore();
}

export function drawFinger(g, f, ghost) {
  g.strokeStyle = ghost ? '#17393bcc' : '#17393b66';
  g.lineWidth = 3;
  circle(g, f.x, f.y, ghost ? 22 : 40);
  if (ghost) { g.fillStyle = '#ffffff80'; g.fill(); }
  g.stroke();
}

// Small, at the bottom of the table between the mats. `kick` is 1 just after a catch, then 0.
export function drawCombo(g, W, H, combo, kick) {
  g.font = `${24 + kick * 10}px Shrikhand, serif`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.lineWidth = 6;
  g.strokeStyle = '#fffaf0';
  g.strokeText(`x${combo}`, W / 2, H - 14);
  g.fillStyle = '#c8322b';
  g.fillText(`x${combo}`, W / 2, H - 14);
}

// A bar at the top of the table, clear of both hands.
export function drawClock(g, W, left) {
  const w = W * 0.16, y = 18;
  g.lineCap = 'round';
  for (const [share, color, width] of [[1, '#fffaf0', 14], [left, left < 0.35 ? '#c8322b' : INK, 8]]) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath(); g.moveTo(W / 2 - w / 2, y); g.lineTo(W / 2 - w / 2 + w * share, y); g.stroke();
  }
}
