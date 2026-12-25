// Everything on the table is put together here, from rendered pictures and the chosen skins.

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

const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };

// ---- pictures: 3D renders of everything on the table, seen from above (see tools/diner) ---------------
// Sizes below are in the renders' own units. Until a picture has arrived, plain shapes stand in for it.

const COINS = ['gold', 'copper', 'silver', 'cap', 'chip', 'cookie'];
const UNITS = { things: 1600, bars: 440, rail: 440, napkin: 320, card: 240, 'card-shadow': 240, floor: 400, table: 860 };
for (const id of COINS) UNITS[`coin-${id}`] = 720;
const WEAR = { hard: ['grit', 'scuffs'], wood: ['wood', 'scuffs'], cloth: ['cloth', 'folds'], card: ['paper', 'card'] }; // fine grain, and bigger marks
for (const name of new Set(Object.values(WEAR).flat())) UNITS[`wear-${name}`] = 1;
const WORN = 0.35; // how much of it shows. Keep it faint
const pics = {};
if (typeof Image !== 'undefined') for (const name in UNITS) pics[name] = Object.assign(new Image(), { src: `img/play-${name}.webp` });

// One small picture of every skin, for the purse and the skins page.
const rewards = {};
export const reward = (kind, id) => rewards[`${kind}-${id}`] ??= Object.assign(new Image(), { src: `img/reward-${kind}-${id}.webp` });

const there = (name) => pics[name]?.naturalWidth > 0;
export const ready = Promise.all(Object.values(pics).map((p) => p.decode().catch(() => {})));

// Part of a picture, x, y, w, h in its units, drawn into a rectangle.
function piece(g, name, x, y, w, h, dx, dy, dw, dh) {
  const k = pics[name].naturalWidth / UNITS[name];
  g.drawImage(pics[name], x * k, y * k, w * k, h * k, dx, dy, dw, dh);
}

// Lays the wear of what it's made of over a freshly painted table or board. Middle grey in these leaves the paint as it is.
function wearDown(g, feel, w, h) {
  const [grain, marks] = WEAR[feel].map((n) => `wear-${n}`);
  if (!there(grain) || !there(marks)) return;
  g.save();
  g.globalCompositeOperation = 'hard-light';
  g.globalAlpha = WORN;
  g.drawImage(pics[marks], 0, 0, w, h);
  const p = g.createPattern(pics[grain], 'repeat');
  p.setTransform(new DOMMatrix().scale(0.5));
  g.fillStyle = p; g.fillRect(0, 0, w, h);
  g.restore();
}

// Stretches a framed picture around a rectangle without stretching its corners. `edge` is where the frame's inside
// begins in the picture and `corner` how much of each corner to leave alone; `k` is pixels per unit.
function frame(g, name, W, H, edge, corner, k, w, h, middle = true) {
  const xs = [0, corner, W - corner, W], ys = [0, corner, H - corner, H], at = (size) => [-edge * k, (corner - edge) * k, size - (corner - edge) * k, size + edge * k];
  const dx = at(w), dy = at(h);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (i === 1 && j === 1 && !middle) continue;
    piece(g, name, xs[i], ys[j], xs[i + 1] - xs[i], ys[j + 1] - ys[j], dx[i], dy[j], dx[i + 1] - dx[i], dy[j + 1] - dy[j]);
  }
}

// Floor and table. `box` is the table rectangle on screen.
export function drawRoom(vw, vh, dpr, box, table) {
  return bitmap(vw, vh, dpr, (g) => {
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#2a1518'; g.fillRect(0, 0, vw, vh);
    if (there('floor')) for (let y = 0; y < vh; y += 184) for (let x = 0; x < vw; x += 184) g.drawImage(pics.floor, x, y, 184, 184);
    const { x, y, w, h } = box, edge = 7;
    g.save();
    g.shadowColor = '#000c';
    g.shadowBlur = 22 * dpr;
    g.shadowOffsetX = 5 * dpr;
    g.shadowOffsetY = 10 * dpr;
    g.fillStyle = '#8fa3a6';
    g.beginPath(); g.roundRect(x - edge + 1, y - edge + 1, w + edge * 2 - 2, h + edge * 2 - 2, 17); g.fill();
    g.restore();

    g.save();
    g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip();
    g.save(); g.translate(x, y); table.paint(g, w, h); wearDown(g, table.feel, w, h); g.restore();
    // a lamp hangs over the middle
    const lamp = g.createRadialGradient(x + w * 0.46, y + h * 0.4, 0, x + w * 0.5, y + h * 0.5, w * 0.62);
    lamp.addColorStop(0, '#ffe2b04a'); lamp.addColorStop(0.45, '#ffe2b01a'); lamp.addColorStop(0.7, '#20102000'); lamp.addColorStop(1, '#1a0c2a70');
    g.fillStyle = lamp; g.fillRect(x, y, w, h);
    g.restore();
    if (there('table')) { g.translate(x, y); frame(g, 'table', 860, 430, 30, 60, 0.78, w, h, false); }
  });
}

// Metal rails along both long sides.
export function drawRails(g, w, h, alpha) {
  g.globalAlpha = alpha;
  for (const y of [0, h - 8]) {
    if (there('rail')) {
      for (const [x, sw, dx, dw] of [[14, 40, 3, 26], [54, 332, 29, w - 58], [386, 40, w - 29, 26]]) piece(g, 'rail', x, 20, sw, 20, dx, y - 2, dw, 12);
    } else { g.fillStyle = '#b8c4c6'; g.fillRect(4, y, w - 8, 8); }
  }
  g.globalAlpha = 1;
}

// A board is its skin printed on a sheet of card. It is put together once for each size and skin.
const boards = new Map();
ready.then(() => boards.clear());
function makeBoard(w, h, board, scale) {
  const key = `${board.id} ${Math.round(w)} ${Math.round(h)} ${scale} ${there('card')}`;
  if (!boards.has(key)) {
    if (boards.size > 11) boards.clear();
    boards.set(key, bitmap(w, h, scale, (g) => {
      board.paint(g, w, h);
      wearDown(g, board.feel, w, h);
      if (!there('card')) return;
      g.imageSmoothingQuality = 'high';
      for (const how of ['multiply', 'destination-in']) {
        // each of the nine parts would wipe out the others, so the card is put together first
        g.globalCompositeOperation = how;
        g.drawImage(bitmap(w, h, scale, (c) => frame(c, 'card', 240, 240, 40, 90, 0.5, w, h)), 0, 0, w, h);
      }
    }));
  }
  return boards.get(key);
}

// `m` is a mat's rectangle {x0, x1, y0, y1} as shown now, `to` the one it is on its way to.
export function drawMat(g, m, board, to = m) {
  const w = m.x1 - m.x0 - 12, h = m.y1 - m.y0 - 12;
  g.save();
  g.translate(m.x0 + 6, m.y0 + 6);
  if (there('card-shadow')) frame(g, 'card-shadow', 240, 240, 40, 90, 0.5, w, h);
  g.drawImage(makeBoard(to.x1 - to.x0 - 12, to.y1 - to.y0 - 12, board, g.getTransform().a), 0, 0, w, h);
  g.restore();
}

export const makeCoin = (R, dpr, skin) => ({
  R, id: skin.id,
  flat: bitmap(R * 2 + 4, R * 2 + 4, dpr, (g) => { g.translate(R + 2, R + 2); skin.paint(g, R); }), // stands in for the picture
});

// A round shadow, dark inside and fading out over `soft` on either side of its edge.
function softShadow(g, x, y, r, soft, dark) {
  const from = Math.max(0, r - soft), to = r + soft, s = g.createRadialGradient(x, y, from, x, y, to);
  for (const k of [0, 0.25, 0.5, 0.75, 1]) s.addColorStop(k, `rgba(6, 20, 24, ${dark * (1 - k * k * (3 - 2 * k))})`);
  g.fillStyle = s;
  g.fillRect(x - to, y - to, to * 2, to * 2);
}

// The coin was rendered at 16 angles, so that the light stays put while it turns. `c.z` is its height and `tilt` how
// far it leans along `c.rockDir`: the higher it is, the bigger it looks and the softer and further off its shadow.
export function drawCoin(g, art, c, { tilt = 0, scale = 1, alpha = 1 } = {}) {
  const z = c.z ?? 0, name = `coin-${art.id}`, step = TAU / 16, R = art.R * scale, up = Math.abs(tilt) * R * 0.6 + z;
  const s = (R * (1 + z * 0.005) * 180) / 75;
  g.globalAlpha = alpha;
  softShadow(g, c.x + R * 0.06 + up * 0.5, c.y + R * 0.1 + up * 0.75, R * 0.98, R * 0.24 + up * 0.45, 0.5 / (1 + up * 0.025));
  if (up < 12) softShadow(g, c.x + 0.5, c.y + 1.5, R, R * 0.1, 0.28 * (1 - up / 12)); // where it touches the table
  g.save();
  g.translate(c.x, c.y);
  if (tilt) { g.rotate(c.rockDir); g.scale(1 - Math.abs(tilt) * 0.55, 1); g.rotate(-c.rockDir); }
  if (there(name)) {
    const turn = Math.round(c.angle / step), i = ((turn % 16) + 16) % 16;
    g.rotate(c.angle - turn * step);
    piece(g, name, (i % 4) * 180, Math.floor(i / 4) * 180, 180, 180, -s / 2, -s / 2, s, s);
  } else { g.rotate(c.angle); g.drawImage(art.flat, -R, -R, R * 2, R * 2); }
  g.restore();
  g.globalAlpha = 1;
}

// Where each thing is in the sheet. All are 80 units in radius, in cells of 320.
const CELLS = { cup: 0, saucer: 1, salt: 2, pepper: 3, plate: 4, cracked: 5, coaster: 6, stain: 7 };
const PLAIN = { salt: '#fdfdf8', pepper: '#2b2b2e', coaster: '#2f8f86', stain: '#5b2f16' };

function thing(g, what, x, y, r, which = 0) {
  if (there('things')) {
    const cell = CELLS[what] + which, k = r / 80;
    piece(g, 'things', (cell % 5) * 320, Math.floor(cell / 5) * 320, 320, 320, x - 130 * k, y - 135 * k, 320 * k, 320 * k);
  } else { g.fillStyle = PLAIN[what] ?? '#fffaf0'; circle(g, x, y, r); g.fill(); }
}

export const drawCoaster = (g, t, pop) => thing(g, 'coaster', t.x, t.y, t.r * pop);
export const drawPatch = (g, p, grow = 1) => { if (grow > 0) thing(g, 'stain', p.x, p.y, p.r * grow, Math.abs(Math.round((p.turn ?? 0) * 10)) % 3); };

export function drawObstacle(g, o, pop = 1, x = o.x, y = o.y) {
  if (pop < 0.05) return; // too small to see
  const r = o.r * pop;
  if (o.kind === 'straw') drawStraw(g, x, y, o.len, o.r, pop, o.turn);
  else thing(g, o.cracked ? 'cracked' : o.kind, x, y, r);
}

// Reaching `len` each way from the middle. The picture shows a long one: its two ends are drawn
// and as many whole stripes as needed are left out between them. Each length is put together once.
const straws = new Map();
function drawStraw(g, x, y, len, r, pop, turn = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  levelStraw(g, len, r, pop);
  g.restore();
}

function levelStraw(g, len, r, pop) {
  const L = len + r;
  if (!there('bars')) { g.fillStyle = '#d5473d'; g.beginPath(); g.roundRect(-L * pop, -r * pop, L * 2 * pop, r * 2 * pop, r * pop); g.fill(); return; }
  const k = r / 12, w = L * 2 * 1.1, h = 80 * k, { a, b } = g.getTransform(), scale = Math.round(Math.hypot(a, b) * 100) / 100, key = `${len} ${r} ${scale}`;
  if (!straws.has(key)) {
    if (straws.size > 11) straws.clear();
    straws.set(key, makeStraw(L, k, w, h, scale));
  }
  g.drawImage(straws.get(key), -(w / 2) * pop, -(h / 2) * pop, w * pop, h * pop);
}

function makeStraw(L, k, w, h, scale) {
  const skip = Math.max(0, Math.round((400 - (L * 2) / k) / 12.5)) * 12.5, sx = (L * 2) / (400 - skip), half = 220 - skip / 2;
  return bitmap(w, h, scale, (g) => {
    const mid = Math.round((w / 2) * scale) / scale; // on a whole pixel, so the join can't be seen
    piece(g, 'bars', 0, 0, half, 80, mid - half * sx, 0, half * sx, h);
    piece(g, 'bars', 440 - half, 0, half, 80, mid, 0, half * sx, h);
  });
}

export function drawNapkin(g, x, w, h, alpha) {
  const y = h * 0.02, hh = h * 0.96, kx = w / 280, ky = hh / 350;
  g.globalAlpha = alpha;
  if (there('napkin')) g.drawImage(pics.napkin, x - 20 * kx, y - 20 * ky, 320 * kx, 390 * ky);
  else { g.fillStyle = '#fbf6ec'; g.fillRect(x, y, w, hh); }
  g.globalAlpha = 1;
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

// Points, at the top right of the space between the mats.
export function drawScore(g, W, matW, score, kick) {
  g.font = `${26 + kick * 8}px Shrikhand, serif`;
  g.textAlign = 'right';
  g.lineJoin = 'round';
  g.lineWidth = 6;
  g.strokeStyle = '#fffaf0';
  g.strokeText(score, W - matW - 12, 33);
  g.fillStyle = INK;
  g.fillText(score, W - matW - 12, 33);
}

// A bar at the top of the table, clear of both hands.
export function drawClock(g, W, left) {
  const w = W * 0.16, y = W < 500 ? 54 : 18; // on a narrow table the points need the top row
  g.lineCap = 'round';
  for (const [share, color, width] of [[1, '#fffaf0', 14], [left, left < 0.35 ? '#c8322b' : INK, 8]]) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath(); g.moveTo(W / 2 - w / 2, y); g.lineTo(W / 2 - w / 2 + w * share, y); g.stroke();
  }
}
